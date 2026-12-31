import type { IvyWalletData } from '../types';

const DB_NAME = 'ivy-libre-db';
const DB_VERSION = 1;
const STORE_NAME = 'wallet';
const RECORD_KEY = 'primary';
const ENCRYPTED_RECORD_KEY = 'primary-encrypted';

function openWalletDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function readRecord<T>(key: string): Promise<T | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openWalletDb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

async function writeRecord(key: string, value: unknown): Promise<boolean> {
  let db: IDBDatabase | null = null;
  try {
    db = await openWalletDb();
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

async function deleteRecord(key: string): Promise<boolean> {
  let db: IDBDatabase | null = null;
  try {
    db = await openWalletDb();
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

export async function readWalletFromIndexedDb(): Promise<Partial<IvyWalletData> | null> {
  return readRecord<Partial<IvyWalletData>>(RECORD_KEY);
}

export async function writeWalletToIndexedDb(data: IvyWalletData): Promise<boolean> {
  return writeRecord(RECORD_KEY, data);
}

export async function clearPlaintextWalletFromIndexedDb(): Promise<boolean> {
  return deleteRecord(RECORD_KEY);
}

export async function readEncryptedVaultFromIndexedDb(): Promise<string | null> {
  return readRecord<string>(ENCRYPTED_RECORD_KEY);
}

export async function writeEncryptedVaultToIndexedDb(vault: string): Promise<boolean> {
  return writeRecord(ENCRYPTED_RECORD_KEY, vault);
}

export async function clearEncryptedVaultFromIndexedDb(): Promise<boolean> {
  return deleteRecord(ENCRYPTED_RECORD_KEY);
}
