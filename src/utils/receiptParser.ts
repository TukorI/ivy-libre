import jsQR from 'jsqr';

export interface ParsedReceiptData {
  source: 'epc-qr' | 'swiss-qr' | 'ocr' | 'manual';
  title: string;
  amount: number | null;
  currency?: string;
  date?: string; // YYYY-MM-DD
  note?: string;
  iban?: string;
  rawText?: string;
}

/**
 * Parse German/Austrian EPC-QR (GiroCode) payload:
 * Line 0: BCD
 * Line 1: 001 / 002
 * Line 5: Beneficiary Name
 * Line 6: IBAN
 * Line 7: EUR12.34
 * Line 10/11: Remittance text
 */
export function parseEpcQrPayload(payload: string): ParsedReceiptData | null {
  const lines = payload.replace(/\r/g, '').split('\n');
  if (lines[0]?.trim() !== 'BCD') return null;

  const beneficiary = lines[5]?.trim() || 'SEPA Payment';
  const iban = lines[6]?.trim() || undefined;
  const amountLine = lines[7]?.trim() || '';
  const amtMatch = amountLine.match(/^([A-Z]{3})?(\d+(?:[.,]\d{1,2})?)$/i);
  const currency = amtMatch?.[1]?.toUpperCase() || 'EUR';
  const amount = amtMatch?.[2] ? parseFloat(amtMatch[2].replace(',', '.')) : null;
  const reference = lines[10]?.trim() || lines[9]?.trim() || lines[11]?.trim() || '';

  return {
    source: 'epc-qr',
    title: beneficiary,
    amount: amount && Number.isFinite(amount) && amount > 0 ? amount : null,
    currency,
    date: new Date().toISOString().slice(0, 10),
    iban,
    note: [reference, iban ? `IBAN: ${iban}` : ''].filter(Boolean).join(' · ') || 'GiroCode / EPC-QR',
    rawText: payload,
  };
}

/**
 * Parse Swiss QR-Bill (SPC) payload:
 * Line 0: SPC
 * Line 3: IBAN
 * Line 5: Creditor Name
 * Line 18: Amount
 * Line 19: Currency (CHF / EUR)
 * Line 28/29: Unstructured message / billing info
 */
export function parseSwissQrPayload(payload: string): ParsedReceiptData | null {
  const lines = payload.replace(/\r/g, '').split('\n');
  if (lines[0]?.trim() !== 'SPC') return null;

  const iban = lines[3]?.trim() || undefined;
  const creditor = lines[5]?.trim() || 'Swiss QR-Bill';
  const rawAmt = lines[18]?.trim() || '';
  const amount = rawAmt ? parseFloat(rawAmt.replace(',', '.')) : null;
  const currency = lines[19]?.trim().toUpperCase() || 'CHF';
  const message = lines[28]?.trim() || lines[29]?.trim() || '';

  return {
    source: 'swiss-qr',
    title: creditor,
    amount: amount && Number.isFinite(amount) && amount > 0 ? amount : null,
    currency,
    date: new Date().toISOString().slice(0, 10),
    iban,
    note: [message, iban ? `IBAN: ${iban}` : ''].filter(Boolean).join(' · ') || 'Swiss QR-Rechnung',
    rawText: payload,
  };
}

export function parseQrPaymentText(payload: string): ParsedReceiptData | null {
  const trimmed = payload.trim();
  if (trimmed.startsWith('BCD')) return parseEpcQrPayload(trimmed);
  if (trimmed.startsWith('SPC')) return parseSwissQrPayload(trimmed);
  return null;
}

/**
 * Decode any QR code inside an image data URL using pure client-side jsQR.
 */
export async function scanQrFromImageDataUrl(dataUrl: string): Promise<string | null> {
  if (typeof Image === 'undefined' || typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1400;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const qr = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });
        resolve(qr?.data ?? null);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/**
 * Parse raw OCR text extracted from a German/Austrian/Swiss/English receipt.
 */
export function parseOcrReceiptText(rawText: string, fallbackFilename = ''): ParsedReceiptData {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // Detect currency
  let currency: string | undefined;
  if (/\bCHF\b|Fr\./i.test(rawText)) currency = 'CHF';
  else if (/€|\bEUR\b/i.test(rawText)) currency = 'EUR';
  else if (/£|\bGBP\b/i.test(rawText)) currency = 'GBP';
  else if (/\$|\bUSD\b/i.test(rawText)) currency = 'USD';

  // Extract date (DD.MM.YYYY, DD.MM.YY, YYYY-MM-DD)
  let date: string | undefined;
  const isoDate = rawText.match(/\b(20\d{2})[-/.](\d{2})[-/.](\d{2})\b/);
  const deDate = rawText.match(/\b(\d{1,2})\.(\d{1,2})\.(20\d{2}|\d{2})\b/);
  if (deDate) {
    const d = deDate[1].padStart(2, '0');
    const m = deDate[2].padStart(2, '0');
    const y = deDate[3].length === 2 ? `20${deDate[3]}` : deDate[3];
    const parsed = new Date(`${y}-${m}-${d}T12:00:00`);
    if (!Number.isNaN(parsed.getTime())) date = `${y}-${m}-${d}`;
  } else if (isoDate) {
    date = `${isoDate[1]}-${isoDate[2]}-${isoDate[3]}`;
  }

  // Extract total amount: prioritize lines with Total/Summe/Gesamt/Zu zahlen
  const totalKeywords = /(summe|gesamt|total|zu\s*zahlen|endbetrag|betrag|brutto|ec-karte|kartenzahlung|visa|mastercard|twint|bar\s*eur)/i;
  const amountRegex = /(\d{1,5}[.,]\d{2})\b/g;

  let bestAmount: number | null = null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (totalKeywords.test(line)) {
      const matches = Array.from(line.matchAll(amountRegex));
      if (matches.length > 0) {
        const lastNum = parseFloat(matches[matches.length - 1][1].replace(',', '.'));
        if (Number.isFinite(lastNum) && lastNum > 0) {
          bestAmount = lastNum;
          break;
        }
      }
    }
  }

  // Fallback: largest plausible receipt total
  if (bestAmount === null) {
    const allAmounts: number[] = [];
    for (const line of lines) {
      if (/(mwst|ust|steuer|rabatt|rückgeld|wechselgeld|gegeben)/i.test(line)) continue;
      for (const m of line.matchAll(amountRegex)) {
        const val = parseFloat(m[1].replace(',', '.'));
        if (Number.isFinite(val) && val > 0 && val < 50000) allAmounts.push(val);
      }
    }
    if (allAmounts.length > 0) {
      bestAmount = Math.max(...allAmounts);
    }
  }

  // Extract merchant title: known DACH chains first, else first meaningful top line
  const knownMerchants = [
    'REWE', 'EDEKA', 'LIDL', 'ALDI', 'BILLA', 'SPAR', 'INTERSPAR', 'HOFER', 'MIGROS',
    'COOP', 'DENNER', 'KAUFLAND', 'PENNY', 'NETTO', 'DM', 'ROSSMANN', 'BIPA', 'MÜLLER',
    'IKEA', 'SHELL', 'ARAL', 'OMV', 'BP', 'STARBUCKS', 'ANKER', 'STRÖCK', 'DB BAHN',
    'ÖBB', 'SBB', 'APOTHEKE', 'BAUHAUS', 'OBI', 'HORNBACH', 'MEDIA MARKT', 'SATURN',
  ];
  let title = '';
  const upperRaw = rawText.toUpperCase();
  for (const chain of knownMerchants) {
    if (upperRaw.includes(chain)) {
      title = chain.charAt(0) + chain.slice(1).toLowerCase();
      if (chain.length <= 3 || chain === 'REWE' || chain === 'LIDL' || chain === 'ALDI' || chain === 'BILLA' || chain === 'SPAR') {
        title = chain;
      }
      break;
    }
  }

  if (!title) {
    const firstClean = lines.find(
      (l) => l.length >= 3 && l.length <= 42 && !/^\d[\d\s.,:/-]+$/.test(l) && !/^(kassenbon|rechnung|quittung|beleg|datum)/i.test(l)
    );
    title = firstClean || fallbackFilename.replace(/\.[^.]+$/, '') || 'Beleg';
  }

  return {
    source: 'ocr',
    title,
    amount: bestAmount,
    currency,
    date: date ?? new Date().toISOString().slice(0, 10),
    rawText,
  };
}

const OCR_WARMED_KEY = 'ivy-libre-ocr-warmed-v1';

export interface OcrCacheStatus {
  qrReady: boolean;
  ocrModelCached: boolean;
  cachedAssetsCount: number;
  lastWarmedAt: string | null;
}

function markOcrWarmed(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(OCR_WARMED_KEY, new Date().toISOString());
    }
  } catch {
    // ignore storage quota errors
  }
}

export async function getOcrCacheStatus(): Promise<OcrCacheStatus> {
  let cachedAssetsCount = 0;
  let lastWarmedAt: string | null = null;
  let hasTrainedDataInCache = false;

  try {
    if (typeof localStorage !== 'undefined') {
      lastWarmedAt = localStorage.getItem(OCR_WARMED_KEY);
    }
  } catch {
    // ignore
  }

  try {
    if (typeof caches !== 'undefined') {
      const cacheNames = await caches.keys();
      for (const name of cacheNames) {
        if (!name.includes('ocr') && !name.includes('workbox')) continue;
        const cache = await caches.open(name);
        const requests = await cache.keys();
        for (const req of requests) {
          const u = req.url.toLowerCase();
          if (u.includes('traineddata') || u.includes('tesseract') || u.includes('deu') || u.includes('eng')) {
            cachedAssetsCount += 1;
            if (u.includes('traineddata')) hasTrainedDataInCache = true;
          }
        }
      }
    }
  } catch {
    // Cache Storage unavailable in restricted browser contexts
  }

  // Fallback check on IndexedDB stores used internally by Tesseract.js
  if (!hasTrainedDataInCache && typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
    try {
      const dbs = await indexedDB.databases();
      if (dbs.some((db) => (db.name ?? '').toLowerCase().includes('tesseract') || (db.name ?? '').toLowerCase().includes('keyval'))) {
        // Only treat as confirmed if Tesseract itself was already warmed cleanly
        if (lastWarmedAt) hasTrainedDataInCache = true;
      }
    } catch {
      // ignore
    }
  }

  return {
    qrReady: true, // jsQR is bundled locally in app assets
    ocrModelCached: hasTrainedDataInCache || Boolean(lastWarmedAt),
    cachedAssetsCount,
    lastWarmedAt,
  };
}

/**
 * Download & cache Tesseract.js WASM + German/English traineddata for offline receipt OCR.
 */
export async function prewarmLocalReceiptOcr(onProgress?: (pct: number) => void): Promise<boolean> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('deu+eng', 1, {
    logger: (msg) => {
      if (typeof msg.progress === 'number') {
        onProgress?.(Math.round(msg.progress * 100));
      }
    },
  });
  try {
    markOcrWarmed();
    return true;
  } finally {
    await worker.terminate();
  }
}

/**
 * Run real offline OCR via lazy-loaded Tesseract.js WASM (German + English).
 */
export async function runLocalReceiptOcr(
  imageDataUrl: string,
  onProgress?: (pct: number) => void
): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('deu+eng', 1, {
    logger: (msg) => {
      if (msg.status === 'recognizing text' && typeof msg.progress === 'number') {
        onProgress?.(Math.round(msg.progress * 100));
      }
    },
  });
  try {
    const { data } = await worker.recognize(imageDataUrl);
    markOcrWarmed();
    return data.text || '';
  } finally {
    await worker.terminate();
  }
}
