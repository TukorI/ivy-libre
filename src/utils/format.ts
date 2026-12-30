import type { TimePeriod } from '../types';

export function formatMoney(
  amount: number,
  currency: string,
  options?: { showDecimals?: boolean; hideBalance?: boolean; showSign?: boolean }
): string {
  if (options?.hideBalance) {
    return '••••••';
  }
  const showDecimals = options?.showDecimals ?? true;
  const abs = Math.abs(amount);
  let formatted: string;
  try {
    formatted = new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0,
    }).format(abs);
  } catch {
    formatted = `${abs.toLocaleString(undefined, {
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0,
    })} ${currency.toUpperCase()}`;
  }

  if (amount < 0) return `-${formatted}`;
  if (options?.showSign && amount > 0) return `+${formatted}`;
  return formatted;
}

export function formatPeriodLabel(period: TimePeriod): string {
  if (period.mode === 'all') return 'All Time';
  if (period.mode === 'year') return String(period.year);
  return new Date(period.year, period.month, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateGroupHeader(iso: string): { label: string; sub: string } {
  const date = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((today.getTime() - target.getTime()) / (1000 * 60 * 60 * 24));

  const sub = date.toLocaleDateString(undefined, { weekday: 'long' });
  if (diffDays === 0) return { label: 'Today', sub: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) };
  if (diffDays === 1) return { label: 'Yesterday', sub: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) };
  return {
    label: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric' }),
    sub,
  };
}

export function toDateTimeLocalValue(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
