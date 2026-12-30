import type { IvyWalletData } from '../types';

function joinWebDavUrl(baseUrl: string, filename: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const cleanFile = filename.trim().replace(/^\/+/, '') || 'ivy-libre-vault.ivye2ee';
  return `${cleanBase}/${cleanFile}`;
}

function authHeader(username: string, password: string): Record<string, string> {
  if (!username && !password) return {};
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return { Authorization: `Basic ${btoa(bin)}` };
}

export async function testWebDavConnection(
  baseUrl: string,
  username: string,
  password: string
): Promise<{ ok: boolean; message: string }> {
  const url = baseUrl.trim();
  if (!url) return { ok: false, message: 'Please enter a WebDAV / Nextcloud URL.' };
  try {
    const res = await fetch(url, {
      method: 'OPTIONS',
      headers: authHeader(username, password),
    });
    if (res.ok || res.status === 204 || res.status === 207 || res.status === 405) {
      return { ok: true, message: `Connected (HTTP ${res.status})` };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: 'Authentication failed (check username / app password).' };
    }
    return { ok: false, message: `Server responded with HTTP ${res.status}.` };
  } catch {
    return {
      ok: false,
      message:
        'Browser blocked the request (CORS) or server unreachable. Allow CORS on Nextcloud/WebDAV or use the encrypted .ivye2ee file sync below.',
    };
  }
}

export async function uploadEncryptedWebDav(params: {
  baseUrl: string;
  username: string;
  password: string;
  filename: string;
  encryptedPayload: string;
}): Promise<void> {
  const target = joinWebDavUrl(params.baseUrl, params.filename);
  const res = await fetch(target, {
    method: 'PUT',
    headers: {
      ...authHeader(params.username, params.password),
      'Content-Type': 'application/json',
    },
    body: params.encryptedPayload,
  });
  if (!res.ok) {
    throw new Error(`WebDAV upload failed (HTTP ${res.status})`);
  }
}

export async function downloadEncryptedWebDav(params: {
  baseUrl: string;
  username: string;
  password: string;
  filename: string;
}): Promise<string> {
  const target = joinWebDavUrl(params.baseUrl, params.filename);
  const res = await fetch(target, {
    method: 'GET',
    headers: authHeader(params.username, params.password),
  });
  if (res.status === 404) {
    throw new Error('No remote vault file found yet. Push an encrypted snapshot first.');
  }
  if (!res.ok) {
    throw new Error(`WebDAV download failed (HTTP ${res.status})`);
  }
  return res.text();
}

function mergeById<T extends { id: string }>(local: T[], remote: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of remote) map.set(item.id, item);
  for (const item of local) map.set(item.id, item);
  return Array.from(map.values());
}

export function mergeWalletData(local: IvyWalletData, remote: IvyWalletData): IvyWalletData {
  const exchangeMap = new Map<string, IvyWalletData['exchangeRates'][number]>();
  for (const r of remote.exchangeRates ?? []) exchangeMap.set(`${r.baseCurrency}:${r.currency}`, r);
  for (const r of local.exchangeRates ?? []) exchangeMap.set(`${r.baseCurrency}:${r.currency}`, r);

  return {
    ...local,
    accounts: mergeById(local.accounts, remote.accounts ?? []),
    categories: mergeById(local.categories, remote.categories ?? []),
    transactions: mergeById(local.transactions, remote.transactions ?? []).sort(
      (a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime()
    ),
    budgets: mergeById(local.budgets, remote.budgets ?? []),
    savingGoals: mergeById(local.savingGoals ?? [], remote.savingGoals ?? []),
    categoryRules: mergeById(local.categoryRules ?? [], remote.categoryRules ?? []),
    loans: mergeById(local.loans ?? [], remote.loans ?? []),
    loanRecords: mergeById(local.loanRecords ?? [], remote.loanRecords ?? []),
    plannedPaymentRules: mergeById(local.plannedPaymentRules ?? [], remote.plannedPaymentRules ?? []),
    exchangeRates: Array.from(exchangeMap.values()),
  };
}

export interface SyncDiffSummary {
  newTransactions: number;
  newAccounts: number;
  newCategories: number;
  newSavingGoals: number;
  totalRemoteTransactions: number;
}

export function computeSyncDiffSummary(local: IvyWalletData, remote: IvyWalletData): SyncDiffSummary {
  const localTxIds = new Set(local.transactions.map((t) => t.id));
  const localAccIds = new Set(local.accounts.map((a) => a.id));
  const localCatIds = new Set(local.categories.map((c) => c.id));
  const localGoalIds = new Set((local.savingGoals ?? []).map((g) => g.id));

  return {
    newTransactions: (remote.transactions ?? []).filter((t) => !localTxIds.has(t.id)).length,
    newAccounts: (remote.accounts ?? []).filter((a) => !localAccIds.has(a.id)).length,
    newCategories: (remote.categories ?? []).filter((c) => !localCatIds.has(c.id)).length,
    newSavingGoals: (remote.savingGoals ?? []).filter((g) => !localGoalIds.has(g.id)).length,
    totalRemoteTransactions: (remote.transactions ?? []).length,
  };
}

