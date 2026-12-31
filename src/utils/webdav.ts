import type { IvyWalletData } from '../types';
import { sanitizeTransactionAttachments } from './pin';

export function isValidHttpUrl(url: string): boolean {
  return /^https?:\/\/.+/i.test(url.trim());
}

export function joinWebDavUrl(baseUrl: string, filename: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const safeSegments = filename
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..');
  const cleanFile = safeSegments.join('/') || 'ivy-libre-vault.ivye2ee';
  if (/\.ivye2ee$/i.test(cleanBase) || cleanBase.toLowerCase().endsWith(`/${cleanFile.toLowerCase()}`)) {
    return cleanBase;
  }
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
  if (!isValidHttpUrl(url)) {
    return { ok: false, message: 'WebDAV URL must start with https:// or http://' };
  }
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
  if (!isValidHttpUrl(params.baseUrl)) {
    throw new Error('WebDAV URL must start with https:// or http://');
  }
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
  if (!isValidHttpUrl(params.baseUrl)) {
    throw new Error('WebDAV URL must start with https:// or http://');
  }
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

function mergeById<T extends { id: string }>(local: T[], remote: T[], preferRemote = false): T[] {
  const map = new Map<string, T>();
  if (preferRemote) {
    for (const item of local) map.set(item.id, item);
    for (const item of remote) map.set(item.id, item);
  } else {
    for (const item of remote) map.set(item.id, item);
    for (const item of local) map.set(item.id, item);
  }
  return Array.from(map.values());
}

export function mergeWalletData(local: IvyWalletData, remote: IvyWalletData): IvyWalletData {
  const localTs = local.updatedAt ? new Date(local.updatedAt).getTime() : 0;
  const remoteTs = remote.updatedAt ? new Date(remote.updatedAt).getTime() : 0;
  const preferRemote = Number.isFinite(remoteTs) && Number.isFinite(localTs) && remoteTs > localTs;

  const exchangeMap = new Map<string, IvyWalletData['exchangeRates'][number]>();
  const applyRates = (rates: IvyWalletData['exchangeRates']) => {
    for (const r of rates ?? []) {
      const base = r.baseCurrency.toUpperCase();
      const cur = r.currency.toUpperCase();
      exchangeMap.set(`${base}:${cur}`, { ...r, baseCurrency: base, currency: cur });
    }
  };
  if (preferRemote) {
    applyRates(local.exchangeRates);
    applyRates(remote.exchangeRates);
  } else {
    applyRates(remote.exchangeRates);
    applyRates(local.exchangeRates);
  }

  const mergedTransactions = mergeById(local.transactions, remote.transactions ?? [], preferRemote)
    .map((t) => ({
      ...t,
      amount: Math.max(0, Number(t.amount) || 0),
      toAmount: t.toAmount !== undefined ? Math.max(0, Number(t.toAmount) || 0) : undefined,
      attachments: sanitizeTransactionAttachments(t.attachments),
    }))
    .sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());

  return {
    ...local,
    accounts: mergeById(local.accounts, remote.accounts ?? [], preferRemote),
    categories: mergeById(local.categories, remote.categories ?? [], preferRemote),
    transactions: mergedTransactions,
    budgets: mergeById(local.budgets, remote.budgets ?? [], preferRemote).map((b) => ({
      ...b,
      amount: Math.max(0, Number(b.amount) || 0),
    })),
    savingGoals: mergeById(local.savingGoals ?? [], remote.savingGoals ?? [], preferRemote).map((g) => ({
      ...g,
      targetAmount: Math.max(0, Number(g.targetAmount) || 0),
      savedAmount: Math.max(0, Number(g.savedAmount) || 0),
    })),
    categoryRules: mergeById(local.categoryRules ?? [], remote.categoryRules ?? [], preferRemote),
    loans: mergeById(local.loans ?? [], remote.loans ?? [], preferRemote).map((l) => ({
      ...l,
      amount: Math.max(0, Number(l.amount) || 0),
    })),
    loanRecords: mergeById(local.loanRecords ?? [], remote.loanRecords ?? [], preferRemote).map((r) => ({
      ...r,
      amount: Math.max(0, Number(r.amount) || 0),
    })),
    plannedPaymentRules: mergeById(local.plannedPaymentRules ?? [], remote.plannedPaymentRules ?? [], preferRemote).map(
      (p) => ({
        ...p,
        amount: Math.max(0, Number(p.amount) || 0),
      })
    ),
    exchangeRates: Array.from(exchangeMap.values()),
  };
}

export interface SyncDiffSummary {
  newTransactions: number;
  newAccounts: number;
  newCategories: number;
  newSavingGoals: number;
  newBudgets: number;
  newLoans: number;
  newPlannedRules: number;
  totalRemoteTransactions: number;
}

export function computeSyncDiffSummary(local: IvyWalletData, remote: IvyWalletData): SyncDiffSummary {
  const localTxIds = new Set(local.transactions.map((t) => t.id));
  const localAccIds = new Set(local.accounts.map((a) => a.id));
  const localCatIds = new Set(local.categories.map((c) => c.id));
  const localGoalIds = new Set((local.savingGoals ?? []).map((g) => g.id));
  const localBudgetIds = new Set((local.budgets ?? []).map((b) => b.id));
  const localLoanIds = new Set((local.loans ?? []).map((l) => l.id));
  const localPlannedIds = new Set((local.plannedPaymentRules ?? []).map((p) => p.id));

  return {
    newTransactions: (remote.transactions ?? []).filter((t) => !localTxIds.has(t.id)).length,
    newAccounts: (remote.accounts ?? []).filter((a) => !localAccIds.has(a.id)).length,
    newCategories: (remote.categories ?? []).filter((c) => !localCatIds.has(c.id)).length,
    newSavingGoals: (remote.savingGoals ?? []).filter((g) => !localGoalIds.has(g.id)).length,
    newBudgets: (remote.budgets ?? []).filter((b) => !localBudgetIds.has(b.id)).length,
    newLoans: (remote.loans ?? []).filter((l) => !localLoanIds.has(l.id)).length,
    newPlannedRules: (remote.plannedPaymentRules ?? []).filter((p) => !localPlannedIds.has(p.id)).length,
    totalRemoteTransactions: (remote.transactions ?? []).length,
  };
}

