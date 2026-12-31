import React, { useEffect, useRef, useState } from 'react';
import { Camera, Upload, Sparkles, Check, QrCode, FileText, X, CheckCircle2, CloudDownload } from 'lucide-react';
import jsQR from 'jsqr';
import { Modal } from './Modal';
import { useWallet } from '../store/useWalletStore';
import { readReceiptFile } from '../utils/pin';
import {
  getOcrCacheStatus,
  parseOcrReceiptText,
  parseQrPaymentText,
  prewarmLocalReceiptOcr,
  runLocalReceiptOcr,
  scanQrFromImageDataUrl,
  type OcrCacheStatus,
} from '../utils/receiptParser';
import { matchCategoryRule } from '../utils/rules';
import { generateId } from '../utils/math';
import type { TransactionAttachment } from '../types';

interface ReceiptScannerModalProps {
  open: boolean;
  onClose: () => void;
}

export const ReceiptScannerModal: React.FC<ReceiptScannerModalProps> = ({ open, onClose }) => {
  const { data, upsertTransaction, notify } = useWallet();
  const lang = data.settings.language === 'de' ? 'de' : 'en';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [scanning, setScanning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [scanBadge, setScanBadge] = useState<string>('');
  const [dragging, setDragging] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);

  const [attachment, setAttachment] = useState<TransactionAttachment | null>(null);
  const [extractedTitle, setExtractedTitle] = useState('');
  const [extractedAmount, setExtractedAmount] = useState('');
  const [extractedDate, setExtractedDate] = useState(new Date().toISOString().slice(0, 10));
  const [extractedNote, setExtractedNote] = useState('');
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [rawOcrText, setRawOcrText] = useState('');
  const [ocrStatus, setOcrStatus] = useState<OcrCacheStatus | null>(null);
  const [prewarmingOcr, setPrewarmingOcr] = useState(false);

  const refreshOcrStatus = () => {
    void getOcrCacheStatus().then(setOcrStatus).catch(() => {});
  };

  // Keep default account and offline OCR status in sync whenever modal opens
  useEffect(() => {
    if (!open) return;
    refreshOcrStatus();
    if (!accountId && data.accounts.length > 0) {
      setAccountId(data.accounts[0].id);
    } else if (accountId && !data.accounts.some((a) => a.id === accountId)) {
      setAccountId(data.accounts[0]?.id ?? '');
    }
  }, [open, accountId, data.accounts]);

  const handlePrewarmOcr = async () => {
    setPrewarmingOcr(true);
    setOcrProgress(0);
    try {
      await prewarmLocalReceiptOcr((pct) => setOcrProgress(pct));
      refreshOcrStatus();
      notify(
        lang === 'de'
          ? 'Offline-OCR Sprachmodell (DE/EN) wurde erfolgreich geladen & zwischengespeichert'
          : 'Offline OCR model (DE/EN) cached for offline use',
        'success'
      );
    } catch {
      notify(
        lang === 'de'
          ? 'OCR-Sprachmodell konnte nicht geladen werden (Internetverbindung prüfen)'
          : 'Could not download OCR model (check internet connection)',
        'error'
      );
    } finally {
      setPrewarmingOcr(false);
    }
  };

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) stopCamera();
    return () => stopCamera();
  }, [open]);

  const resetForm = () => {
    stopCamera();
    setAttachment(null);
    setExtractedTitle('');
    setExtractedAmount('');
    setExtractedDate(new Date().toISOString().slice(0, 10));
    setExtractedNote('');
    setCategoryId('');
    setScanBadge('');
    setOcrProgress(0);
    setRawOcrText('');
  };

  const applyParsedResult = (title: string, amount: number | null, date?: string, note?: string, currency?: string) => {
    setExtractedTitle(title);
    setExtractedAmount(amount !== null ? amount.toFixed(2) : '');
    if (date) setExtractedDate(date);
    if (note) setExtractedNote(note);

    // Match account by currency if available
    if (currency) {
      const matchingAcc = data.accounts.find((a) => a.currency.toUpperCase() === currency.toUpperCase());
      if (matchingAcc) setAccountId(matchingAcc.id);
    }

    // Use real category rules instead of broken substring matching
    const matchedRule = matchCategoryRule(title, note, 'EXPENSE', data.categoryRules);
    if (matchedRule) {
      setCategoryId(matchedRule.categoryId);
    }
  };

  const processFile = async (file: File) => {
    setScanning(true);
    setOcrProgress(0);
    setScanBadge('');
    setRawOcrText('');

    try {
      // Properly compress & validate via readReceiptFile (supports images & PDF up to 4MB)
      const processed = await readReceiptFile(file);
      const nextAtt: TransactionAttachment = {
        id: generateId(),
        ...processed,
      };
      setAttachment(nextAtt);

      if (processed.mimeType === 'application/pdf') {
        setScanBadge(lang === 'de' ? 'PDF angehängt (Betrag bitte prüfen)' : 'PDF attached (please verify amount)');
        applyParsedResult(file.name.replace(/\.pdf$/i, ''), null, new Date().toISOString().slice(0, 10), 'PDF-Beleg');
        return;
      }

      // Step 1: Fast offline QR detection (EPC-QR GiroCode / Swiss QR-Bill)
      const qrRaw = await scanQrFromImageDataUrl(processed.dataUrl);
      if (qrRaw) {
        const qrParsed = parseQrPaymentText(qrRaw);
        if (qrParsed) {
          setScanBadge(
            qrParsed.source === 'epc-qr'
              ? 'EPC-QR / GiroCode erkannt'
              : 'Swiss QR-Rechnung erkannt'
          );
          setRawOcrText(qrRaw);
          applyParsedResult(qrParsed.title, qrParsed.amount, qrParsed.date, qrParsed.note, qrParsed.currency);
          return;
        }
      }

      // Step 2: Real offline Tesseract.js WASM OCR (German + English)
      try {
        const text = await runLocalReceiptOcr(processed.dataUrl, (pct) => setOcrProgress(pct));
        refreshOcrStatus();
        setRawOcrText(text);
        const ocrParsed = parseOcrReceiptText(text, file.name);
        setScanBadge(
          ocrParsed.amount !== null
            ? lang === 'de'
              ? 'Offline-OCR abgeschlossen'
              : 'Offline OCR completed'
            : lang === 'de'
            ? 'OCR fertig — Betrag bitte manuell prüfen'
            : 'OCR done — please verify amount'
        );
        applyParsedResult(ocrParsed.title, ocrParsed.amount, ocrParsed.date, ocrParsed.note, ocrParsed.currency);
      } catch {
        const offlineHint =
          !navigator.onLine
            ? lang === 'de'
              ? 'Offline — Sprachmodell noch nicht gecacht (QR bleibt offline aktiv; Beleg bitte manuell ausfüllen)'
              : 'Offline — OCR model not yet cached (QR works offline; please fill amount manually)'
            : lang === 'de'
            ? 'OCR fehlgeschlagen — Beleg angehängt, Betrag bitte manuell eingeben'
            : 'OCR failed — receipt attached, please enter details manually';
        setScanBadge(offlineHint);
        applyParsedResult(file.name.replace(/\.[a-z0-9]+$/i, ''), null, new Date().toISOString().slice(0, 10));
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Receipt processing failed', 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void processFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const startLiveQrCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      notify(lang === 'de' ? 'Kamera wird in diesem Browser nicht unterstützt' : 'Camera is not supported in this browser', 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
          scanVideoFrame();
        }
      }, 60);
    } catch {
      notify(lang === 'de' ? 'Kamera-Zugriff verweigert' : 'Camera permission denied', 'error');
    }
  };

  const scanVideoFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height);
        if (code?.data) {
          const parsed = parseQrPaymentText(code.data);
          if (parsed) {
            stopCamera();
            setScanBadge(
              parsed.source === 'epc-qr' ? 'GiroCode (EPC-QR) live gescannt' : 'Swiss QR-Rechnung live gescannt'
            );
            setRawOcrText(code.data);
            applyParsedResult(parsed.title, parsed.amount, parsed.date, parsed.note, parsed.currency);
            notify(lang === 'de' ? 'QR-Rechnung erfolgreich gelesen!' : 'QR invoice scanned!', 'success');
            return;
          }
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanVideoFrame);
  };

  const captureCameraPhotoForOcr = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      stopCamera();
      const file = new File([blob], `receipt-${Date.now()}.jpg`, { type: 'image/jpeg' });
      void processFile(file);
    }, 'image/jpeg', 0.85);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(extractedAmount.replace(',', '.'));
    if (!Number.isFinite(num) || num <= 0) {
      notify(lang === 'de' ? 'Bitte einen gültigen Betrag eingeben' : 'Enter a valid amount', 'error');
      return;
    }
    const targetAccountId = accountId || data.accounts[0]?.id;
    if (!targetAccountId) {
      notify(lang === 'de' ? 'Bitte zuerst ein Konto anlegen' : 'Create an account first', 'error');
      return;
    }

    const parsedDate = extractedDate ? new Date(`${extractedDate}T12:00:00`) : new Date();
    const safeDateIso = Number.isNaN(parsedDate.getTime()) ? new Date().toISOString() : parsedDate.toISOString();

    upsertTransaction({
      type: 'EXPENSE',
      accountId: targetAccountId,
      amount: num,
      categoryId: categoryId || undefined,
      title: extractedTitle.trim() || 'Beleg',
      description: extractedNote.trim() || (lang === 'de' ? 'Gescannt mit Offline-Scanner' : 'Scanned with offline scanner'),
      dateTime: safeDateIso,
      attachments: attachment ? [attachment] : undefined,
    });

    resetForm();
    onClose();
  };

  const hasResult = Boolean(attachment || extractedTitle || extractedAmount || scanBadge);

  return (
    <Modal
      open={open}
      onClose={() => {
        stopCamera();
        onClose();
      }}
      title={lang === 'de' ? 'Beleg-OCR & QR-Rechnung (100 % offline)' : 'Offline Receipt OCR & QR Scanner'}
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        {cameraActive ? (
          <div className="space-y-3">
            <div className="relative rounded-xl overflow-hidden bg-black border border-[#2A2A2E]">
              <video ref={videoRef} playsInline muted className="w-full max-h-64 object-cover" />
              <canvas ref={canvasRef} className="hidden" />
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="w-48 h-48 border-2 border-[#12B880] rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
              </div>
              <button
                type="button"
                onClick={stopCamera}
                aria-label="Close camera"
                className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/60 text-white hover:bg-black/80"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#74747A] text-center">
              {lang === 'de'
                ? 'GiroCode (DE/AT) oder Schweizer QR-Rechnung wird automatisch erkannt — oder Foto für Kassenbon-OCR aufnehmen.'
                : 'Auto-detects GiroCode (EPC-QR) & Swiss QR-Bill — or snap a photo for receipt OCR.'}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={captureCameraPhotoForOcr}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC]"
              >
                <Camera className="w-4 h-4" />
                {lang === 'de' ? 'Kassenbon fotografieren (OCR)' : 'Capture Receipt Photo (OCR)'}
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="px-3 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E]"
              >
                {lang === 'de' ? 'Abbrechen' : 'Cancel'}
              </button>
            </div>
          </div>
        ) : !hasResult && !scanning ? (
          <div className="space-y-3">
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-xl p-7 text-center cursor-pointer transition-colors ${
                dragging
                  ? 'border-[#5C3DF5] bg-[#5C3DF5]/10'
                  : 'border-[#5C3DF5]/40 bg-[#5C3DF5]/5 hover:bg-[#5C3DF5]/10'
              }`}
            >
              <div className="mx-auto w-12 h-12 rounded-full bg-[#5C3DF5]/15 text-[#5C3DF5] flex items-center justify-center mb-3">
                <Upload className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
                {lang === 'de' ? 'Kassenbon, QR-Rechnung oder PDF hochladen' : 'Upload Receipt, QR-Bill, or PDF'}
              </p>
              <p className="mt-1 text-xs text-[#74747A]">
                {lang === 'de'
                  ? 'Klicke oder ziehe ein Foto/PDF hierher. Echte Texterkennung (Tesseract WASM) + GiroCode/Swiss-QR laufen 100 % lokal.'
                  : 'Click or drag & drop an image/PDF. Real Tesseract WASM OCR + GiroCode/Swiss-QR run 100% locally.'}
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,application/pdf"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <button
              type="button"
              onClick={startLiveQrCamera}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-xs font-semibold text-[#09090A] dark:text-[#FAFAFC] hover:border-[#5C3DF5]/50 transition-colors"
            >
              <QrCode className="w-4 h-4 text-[#5C3DF5]" />
              {lang === 'de' ? 'Live-Kamera für GiroCode / Swiss-QR & Kassenbon öffnen' : 'Open Live Camera for GiroCode / Swiss-QR & Receipt'}
            </button>

            <div className="p-3 rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-[#FAFAFC] dark:bg-[#09090A] flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="space-y-0.5 min-w-0">
                <p className="flex items-center gap-1.5 font-semibold text-[#12B880]">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  {lang === 'de' ? 'GiroCode / Swiss-QR: Offline bereit' : 'GiroCode / Swiss-QR: Ready offline'}
                </p>
                <p className={`flex items-center gap-1.5 font-medium ${ocrStatus?.ocrModelCached ? 'text-[#12B880]' : 'text-[#74747A]'}`}>
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  {prewarmingOcr
                    ? lang === 'de'
                      ? `Lade DE+EN OCR-Modell… ${ocrProgress}%`
                      : `Downloading DE+EN OCR model… ${ocrProgress}%`
                    : ocrStatus?.ocrModelCached
                    ? lang === 'de'
                      ? 'Beleg-Texterkennung (OCR DE+EN): Offline im Cache'
                      : 'Receipt OCR (DE+EN): Cached for offline use'
                    : lang === 'de'
                    ? 'Beleg-OCR (DE+EN): Lädt beim ersten Scan (~10 MB)'
                    : 'Receipt OCR (DE+EN): Downloads on first scan (~10 MB)'}
                </p>
              </div>
              {!ocrStatus?.ocrModelCached && (
                <button
                  type="button"
                  disabled={prewarmingOcr}
                  onClick={() => void handlePrewarmOcr()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#5C3DF5]/10 text-[#5C3DF5] font-semibold hover:bg-[#5C3DF5]/20 disabled:opacity-50 shrink-0"
                >
                  <CloudDownload className="w-3.5 h-3.5" />
                  {prewarmingOcr
                    ? lang === 'de'
                      ? 'Lädt…'
                      : 'Loading…'
                    : lang === 'de'
                    ? 'Offline vorab laden'
                    : 'Pre-cache offline'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            {/* Preview & OCR Progress */}
            <div className="flex items-start gap-3 p-3 rounded-xl bg-[#FAFAFC] dark:bg-[#09090A] border border-[#EBEBF0] dark:border-[#2A2A2E]">
              {attachment ? (
                attachment.mimeType.startsWith('image/') ? (
                  <img
                    src={attachment.dataUrl}
                    alt="Receipt preview"
                    className="w-16 h-20 object-cover rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] shrink-0"
                  />
                ) : (
                  <div className="w-16 h-20 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#5C3DF5]/10 text-[#5C3DF5] flex items-center justify-center shrink-0">
                    <FileText className="w-7 h-7" />
                  </div>
                )
              ) : (
                <div className="w-14 h-14 rounded-lg bg-[#12B880]/15 text-[#12B880] flex items-center justify-center shrink-0">
                  <QrCode className="w-6 h-6" />
                </div>
              )}

              <div className="flex-1 min-w-0">
                {scanning ? (
                  <div className="space-y-2 py-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#5C3DF5]">
                      <Sparkles className="w-4 h-4 animate-pulse shrink-0" />
                      <span>
                        {lang === 'de'
                          ? `Lokale OCR-Erkennung läuft… ${ocrProgress}%`
                          : `Running local WASM OCR… ${ocrProgress}%`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#EBEBF0] dark:bg-[#232327] overflow-hidden">
                      <div
                        className="h-full bg-[#5C3DF5] transition-all duration-200"
                        style={{ width: `${Math.max(8, ocrProgress)}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#12B880]/15 text-[#12B880] text-[11px] font-bold">
                      <Check className="w-3 h-3" />
                      {scanBadge || (lang === 'de' ? 'Bereit zur Buchung' : 'Ready to save')}
                    </div>
                    {attachment && (
                      <p className="mt-1 text-[11px] text-[#74747A] truncate">
                        {attachment.name} ({Math.round(attachment.size / 1024)} KB)
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={resetForm}
                      className="mt-1 text-[11px] font-semibold text-[#5C3DF5] hover:underline"
                    >
                      {lang === 'de' ? 'Anderen Beleg / QR scannen' : 'Scan another receipt / QR'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {!scanning && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#74747A] mb-1">
                      {lang === 'de' ? 'Händler / Empfänger' : 'Merchant / Payee'}
                    </label>
                    <input
                      type="text"
                      required
                      value={extractedTitle}
                      onChange={(e) => setExtractedTitle(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#74747A] mb-1">
                      {lang === 'de' ? 'Betrag' : 'Amount'} ({data.accounts.find((a) => a.id === accountId)?.currency ?? data.settings.currency})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={extractedAmount}
                      onChange={(e) => setExtractedAmount(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#74747A] mb-1">
                      {lang === 'de' ? 'Datum' : 'Date'}
                    </label>
                    <input
                      type="date"
                      value={extractedDate}
                      onChange={(e) => setExtractedDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#74747A] mb-1">
                      {lang === 'de' ? 'Konto' : 'Account'}
                    </label>
                    <select
                      value={accountId}
                      onChange={(e) => setAccountId(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-xs"
                    >
                      {data.accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.currency})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#74747A] mb-1">
                      {lang === 'de' ? 'Kategorie' : 'Category'}
                    </label>
                    <select
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-xs"
                    >
                      <option value="">{lang === 'de' ? 'Keine' : 'None'}</option>
                      {data.categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#74747A] mb-1">
                    {lang === 'de' ? 'Notiz / Referenz (optional)' : 'Note / Reference (optional)'}
                  </label>
                  <input
                    type="text"
                    value={extractedNote}
                    onChange={(e) => setExtractedNote(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-xs"
                  />
                </div>

                {rawOcrText && (
                  <details className="text-xs text-[#74747A]">
                    <summary className="cursor-pointer font-medium hover:text-[#09090A] dark:hover:text-[#FAFAFC]">
                      {lang === 'de' ? 'Erkannten Rohtext anzeigen' : 'View extracted raw text'}
                    </summary>
                    <pre className="mt-1.5 p-2.5 rounded-lg bg-[#FAFAFC] dark:bg-[#09090A] border border-[#EBEBF0] dark:border-[#2A2A2E] max-h-28 overflow-auto font-mono text-[10px] whitespace-pre-wrap">
                      {rawOcrText}
                    </pre>
                  </details>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-[#EBEBF0] dark:border-[#242428]">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-[#74747A]"
                  >
                    {lang === 'de' ? 'Abbrechen' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#12B880] text-white hover:bg-[#0E9668]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {lang === 'de' ? 'Beleg & Buchung speichern' : 'Save Receipt & Transaction'}
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </div>
    </Modal>
  );
};
