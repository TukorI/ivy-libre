const PBKDF2_PIN_ITERATIONS = 210000;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64: string): Uint8Array {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePinPbkdf2(pin: string, saltHex: string): Promise<string> {
  const saltBytes = fromHex(saltHex);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`ivy-libre-pin-v2:${pin}`),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: PBKDF2_PIN_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return toHex(new Uint8Array(bits));
}

async function hashPinLegacySha256(pin: string, saltHex: string): Promise<string> {
  const payload = new TextEncoder().encode(`ivy-libre-pin-v1:${saltHex}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', payload);
  return toHex(new Uint8Array(digest));
}

export async function hashPin(
  pin: string,
  existingSalt?: string
): Promise<{ hash: string; salt: string; algorithm: 'pbkdf2-sha256' }> {
  const saltBytes = existingSalt ? null : crypto.getRandomValues(new Uint8Array(16));
  const salt = existingSalt ?? toHex(saltBytes!);
  const hash = await derivePinPbkdf2(pin, salt);
  return {
    hash,
    salt,
    algorithm: 'pbkdf2-sha256',
  };
}

export async function verifyPin(
  pin: string,
  storedHash: string,
  storedSalt: string,
  algorithm?: 'pbkdf2-sha256' | 'sha256'
): Promise<boolean> {
  if (!storedHash || !storedSalt) return false;
  if (algorithm === 'pbkdf2-sha256') {
    const derived = await derivePinPbkdf2(pin, storedSalt);
    return timingSafeEqual(derived, storedHash);
  }
  // Support legacy SHA-256 hashes gracefully and also try PBKDF2 if algorithm wasn't stored
  const legacy = await hashPinLegacySha256(pin, storedSalt);
  if (timingSafeEqual(legacy, storedHash)) return true;
  const pbkdf2 = await derivePinPbkdf2(pin, storedSalt);
  return timingSafeEqual(pbkdf2, storedHash);
}

/**
 * Check whether a platform biometric authenticator (TouchID, FaceID, Windows Hello) is available.
 */
export async function isWebAuthnPlatformAvailable(): Promise<boolean> {
  try {
    if (
      typeof window === 'undefined' ||
      typeof navigator === 'undefined' ||
      !navigator.credentials ||
      typeof PublicKeyCredential === 'undefined'
    ) {
      return false;
    }
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Enroll a real local WebAuthn platform credential for biometric unlock.
 */
export async function registerBiometricCredential(
  label = 'This Device'
): Promise<{ credentialId: string; label: string }> {
  if (typeof navigator === 'undefined' || !navigator.credentials?.create) {
    throw new Error('WebAuthn is not supported in this browser.');
  }
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userId = crypto.getRandomValues(new Uint8Array(16));

  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: 'Ivy Libre',
        id: window.location.hostname || undefined,
      },
      user: {
        id: userId,
        name: 'ivy-libre-local-user',
        displayName: 'Ivy Libre Local Vault',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 }, // ES256
        { type: 'public-key', alg: -257 }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;

  if (!cred || !cred.rawId) {
    throw new Error('Biometric registration was cancelled.');
  }

  return {
    credentialId: bytesToBase64Url(new Uint8Array(cred.rawId)),
    label,
  };
}

/**
 * Verify the previously enrolled local WebAuthn credential.
 */
export async function authenticateBiometricCredential(credentialId: string): Promise<boolean> {
  if (!credentialId || typeof navigator === 'undefined' || !navigator.credentials?.get) {
    return false;
  }
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const expectedChallenge = bytesToBase64Url(challenge);
  const credIdBytes = base64UrlToBytes(credentialId);
  const rpId = window.location.hostname || undefined;

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId,
      allowCredentials: [
        {
          id: credIdBytes.slice().buffer,
          type: 'public-key',
        },
      ],
      userVerification: 'required',
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!assertion || !assertion.rawId || !assertion.response) {
    return false;
  }

  const returnedId = bytesToBase64Url(new Uint8Array(assertion.rawId));
  if (!timingSafeEqual(returnedId, credentialId)) {
    return false;
  }

  const authResp = assertion.response as AuthenticatorAssertionResponse;
  if (!authResp.clientDataJSON || !authResp.authenticatorData) {
    return false;
  }

  try {
    const clientData = JSON.parse(new TextDecoder().decode(authResp.clientDataJSON)) as {
      type?: string;
      challenge?: string;
      origin?: string;
    };
    if (clientData.type !== 'webauthn.get') return false;
    if (!clientData.challenge || !timingSafeEqual(clientData.challenge, expectedChallenge)) return false;
    if (clientData.origin !== window.location.origin) return false;

    const authData = new Uint8Array(authResp.authenticatorData);
    if (authData.length < 37) return false;
    const flags = authData[32];
    const userPresent = (flags & 0x01) !== 0;
    const userVerified = (flags & 0x04) !== 0;
    if (!userPresent || !userVerified) return false;

    if (rpId && typeof crypto !== 'undefined' && crypto.subtle) {
      const expectedRpHash = new Uint8Array(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rpId))
      );
      const actualRpHash = authData.slice(0, 32);
      if (!timingSafeEqual(bytesToBase64Url(actualRpHash), bytesToBase64Url(expectedRpHash))) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

const ALLOWED_RECEIPT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'application/pdf',
]);

const SAFE_ATTACHMENT_DATA_URL_RE =
  /^data:(?:image\/(?:jpeg|jpg|png|webp|gif|heic|heif)|application\/pdf);base64,[A-Za-z0-9+/=]+$/i;

export function isAllowedReceiptMimeType(mimeType: string | undefined | null): boolean {
  if (!mimeType) return false;
  return ALLOWED_RECEIPT_MIME_TYPES.has(mimeType.trim().toLowerCase());
}

export function isSafeAttachmentDataUrl(dataUrl: string | undefined | null): boolean {
  if (typeof dataUrl !== 'string') return false;
  const trimmed = dataUrl.trim();
  if (!trimmed || trimmed.length > 8 * 1024 * 1024) return false;
  return SAFE_ATTACHMENT_DATA_URL_RE.test(trimmed);
}

export function sanitizeTransactionAttachments<
  T extends { id?: string; name?: string; mimeType?: string; size?: number; dataUrl?: string }
>(attachments: T[] | undefined): T[] | undefined {
  if (!Array.isArray(attachments) || attachments.length === 0) return undefined;
  const clean = attachments.filter(
    (att) =>
      att &&
      typeof att.name === 'string' &&
      isAllowedReceiptMimeType(att.mimeType) &&
      isSafeAttachmentDataUrl(att.dataUrl)
  );
  return clean.length > 0 ? clean : undefined;
}

export async function readReceiptFile(file: File): Promise<{
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}> {
  if (file.size > 4 * 1024 * 1024) {
    throw new Error('File too large (max 4 MB per receipt)');
  }

  const normalizedMime = (file.type || '').trim().toLowerCase();
  if (!isAllowedReceiptMimeType(normalizedMime)) {
    throw new Error('Unsupported receipt format (only JPEG, PNG, WEBP, GIF, HEIC or PDF allowed)');
  }

  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });

  // Compress large raster images cleanly in browser so IndexedDB and E2EE vaults stay fast
  if (normalizedMime.startsWith('image/') && typeof Image !== 'undefined') {
    try {
      const compressed = await new Promise<string>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1280;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        img.onerror = () => reject(new Error('Invalid image'));
        img.src = rawUrl;
      });
      if (isSafeAttachmentDataUrl(compressed)) {
        return {
          name: file.name,
          mimeType: compressed.startsWith('data:image/jpeg;') ? 'image/jpeg' : normalizedMime,
          size: compressed.length,
          dataUrl: compressed,
        };
      }
    } catch {
      // Fallback to validated raw data URL (e.g. HEIC on browsers without canvas HEIC decode)
    }
  }

  if (!isSafeAttachmentDataUrl(rawUrl)) {
    throw new Error('Receipt file failed validation');
  }

  return {
    name: file.name,
    mimeType: normalizedMime,
    size: file.size,
    dataUrl: rawUrl,
  };
}
