import type { IvyWalletData } from '../types';

export interface EncryptedVaultEnvelope {
  v: 1 | 2;
  app: 'ivy-libre';
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iter: number;
  updatedAt: string;
  salt: string;
  iv: string;
  ciphertext: string;
}

const PBKDF2_ITERATIONS = 250_000;
const MIN_ALLOWED_ITERATIONS = 100_000;
const MAX_ALLOWED_ITERATIONS = 2_000_000;

function toExactBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer;
}

function buildEnvelopeAad(meta: {
  v: number;
  app: string;
  alg: string;
  kdf: string;
  iter: number;
  updatedAt: string;
}): ArrayBuffer {
  const canonical = `${meta.app}:v${meta.v}:${meta.alg}:${meta.kdf}:${meta.iter}:${meta.updatedAt}`;
  return new TextEncoder().encode(canonical).buffer;
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toExactBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Strip device-local security secrets (PIN hashes, WebAuthn credentials, WebDAV config)
 * before encrypting a portable backup/cloud vault.
 */
export function sanitizeWalletForPortableVault(data: IvyWalletData): IvyWalletData {
  const {
    pinHash: _ph,
    pinSalt: _ps,
    pinAlgorithm: _pa,
    webauthnCredentialId: _wc,
    webauthnLabel: _wl,
    localEncryptionEnabled: _le,
    autoLockOnBlur: _ab,
    autoLockMinutes: _am,
    webdav: _wd,
    ...portableSettings
  } = data.settings;

  return {
    ...data,
    settings: portableSettings,
  };
}

export async function encryptVault(data: IvyWalletData, passphrase: string): Promise<string> {
  if (!passphrase || passphrase.length < 4) {
    throw new Error('Passphrase must be at least 4 characters long.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS);
  const updatedAt = new Date().toISOString();
  const aad = buildEnvelopeAad({
    v: 2,
    app: 'ivy-libre',
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iter: PBKDF2_ITERATIONS,
    updatedAt,
  });

  const plaintext = new TextEncoder().encode(JSON.stringify({ updatedAt, data }));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toExactBuffer(iv), additionalData: aad },
    key,
    plaintext
  );

  const envelope: EncryptedVaultEnvelope = {
    v: 2,
    app: 'ivy-libre',
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iter: PBKDF2_ITERATIONS,
    updatedAt,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
  };

  return JSON.stringify(envelope, null, 2);
}

export async function decryptVault(
  rawEnvelope: string,
  passphrase: string
): Promise<{ data: IvyWalletData; updatedAt: string }> {
  let envelope: Partial<EncryptedVaultEnvelope>;
  try {
    envelope = JSON.parse(rawEnvelope) as Partial<EncryptedVaultEnvelope>;
  } catch {
    throw new Error('Invalid encrypted vault format.');
  }
  if (
    !envelope ||
    (envelope.v !== 1 && envelope.v !== 2) ||
    envelope.app !== 'ivy-libre' ||
    envelope.alg !== 'AES-256-GCM' ||
    envelope.kdf !== 'PBKDF2-SHA256' ||
    !envelope.salt ||
    !envelope.iv ||
    !envelope.ciphertext
  ) {
    throw new Error('Unsupported or corrupted E2EE vault envelope.');
  }

  const iter = Number(envelope.iter);
  if (!Number.isInteger(iter) || iter < MIN_ALLOWED_ITERATIONS || iter > MAX_ALLOWED_ITERATIONS) {
    throw new Error('Invalid E2EE key derivation parameters.');
  }

  let salt: Uint8Array;
  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    salt = fromBase64(envelope.salt);
    iv = fromBase64(envelope.iv);
    ciphertext = fromBase64(envelope.ciphertext);
  } catch {
    throw new Error('Corrupted E2EE vault encoding.');
  }

  if (salt.length < 16 || iv.length !== 12 || ciphertext.length < 16) {
    throw new Error('Corrupted E2EE cryptographic parameters.');
  }

  const key = await deriveAesKey(passphrase, salt, iter);

  try {
    const decryptParams: AesGcmParams =
      envelope.v === 2
        ? {
            name: 'AES-GCM',
            iv: toExactBuffer(iv),
            additionalData: buildEnvelopeAad({
              v: 2,
              app: envelope.app,
              alg: envelope.alg,
              kdf: envelope.kdf,
              iter,
              updatedAt: String(envelope.updatedAt ?? ''),
            }),
          }
        : {
            name: 'AES-GCM',
            iv: toExactBuffer(iv),
          };

    const decrypted = await crypto.subtle.decrypt(decryptParams, key, toExactBuffer(ciphertext));
    const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as {
      updatedAt?: string;
      data: IvyWalletData;
    };
    if (!parsed?.data || !Array.isArray(parsed.data.accounts) || !Array.isArray(parsed.data.transactions)) {
      throw new Error('Vault payload missing wallet data.');
    }
    return {
      data: parsed.data,
      updatedAt: parsed.updatedAt ?? envelope.updatedAt ?? new Date().toISOString(),
    };
  } catch {
    throw new Error('Decryption failed — check your passphrase.');
  }
}
