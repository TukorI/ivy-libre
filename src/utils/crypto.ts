import type { IvyWalletData } from '../types';

export interface EncryptedVaultEnvelope {
  v: 1;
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
      salt: salt.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptVault(data: IvyWalletData, passphrase: string): Promise<string> {
  if (!passphrase || passphrase.length < 4) {
    throw new Error('Passphrase must be at least 4 characters long.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS);
  const updatedAt = new Date().toISOString();
  const plaintext = new TextEncoder().encode(JSON.stringify({ updatedAt, data }));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    plaintext
  );

  const envelope: EncryptedVaultEnvelope = {
    v: 1,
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
  let envelope: EncryptedVaultEnvelope;
  try {
    envelope = JSON.parse(rawEnvelope) as EncryptedVaultEnvelope;
  } catch {
    throw new Error('Invalid encrypted vault format.');
  }
  if (!envelope || envelope.v !== 1 || !envelope.salt || !envelope.iv || !envelope.ciphertext) {
    throw new Error('Unsupported or corrupted E2EE vault envelope.');
  }

  const salt = fromBase64(envelope.salt);
  const iv = fromBase64(envelope.iv);
  const ciphertext = fromBase64(envelope.ciphertext);
  const key = await deriveAesKey(passphrase, salt, envelope.iter || PBKDF2_ITERATIONS);

  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      key,
      ciphertext.buffer as ArrayBuffer
    );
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
