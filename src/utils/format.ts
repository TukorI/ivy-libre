import type { TimePeriod } from '../types';

function resolveActiveLang(explicit?: 'de' | 'en'): 'de' | 'en' {
  if (explicit) return explicit;
  if (typeof document !== 'undefined' && document.documentElement.lang.toLowerCase().startsWith('de')) {
    return 'de';
  }
  return 'en';
}

function resolveLocale(lang?: 'de' | 'en'): string {
  return resolveActiveLang(lang) === 'de' ? 'de-DE' : 'en-US';
}

export function formatMoney(
  amount: number,
  currency: string,
  options?: { showDecimals?: boolean; hideBalance?: boolean; showSign?: boolean; lang?: 'de' | 'en' }
): string {
  if (options?.hideBalance) {
    return '••••••';
  }
  const showDecimals = options?.showDecimals ?? true;
  const locale = resolveLocale(options?.lang);
  const abs = Math.abs(amount);
  let formatted: string;
  try {
    formatted = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0,
    }).format(abs);
  } catch {
    formatted = `${abs.toLocaleString(locale, {
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0,
    })} ${currency.toUpperCase()}`;
  }

  if (amount < 0) return `-${formatted}`;
  if (options?.showSign && amount > 0) return `+${formatted}`;
  return formatted;
}

export function formatPeriodLabel(period: TimePeriod, lang?: 'de' | 'en'): string {
  const active = resolveActiveLang(lang);
  if (period.mode === 'all') return active === 'de' ? 'Gesamtzeitraum' : 'All Time';
  if (period.mode === 'year') return String(period.year);
  return new Date(period.year, period.month, 1).toLocaleDateString(resolveLocale(active), {
    month: 'long',
    year: 'numeric',
  });
}

export function formatShortDate(iso: string, lang?: 'de' | 'en'): string {
  const active = resolveActiveLang(lang);
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return active === 'de' ? 'Ungültiges Datum' : 'Invalid date';
  return date.toLocaleDateString(resolveLocale(active), {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateGroupHeader(iso: string, lang?: 'de' | 'en'): { label: string; sub: string } {
  const active = resolveActiveLang(lang);
  const locale = resolveLocale(active);
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return { label: active === 'de' ? 'Unbekannt' : 'Unknown', sub: '' };
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((today.getTime() - target.getTime()) / (1000 * 60 * 60 * 24));

  const sub = date.toLocaleDateString(locale, { weekday: 'long' });
  if (diffDays === 0) {
    return {
      label: active === 'de' ? 'Heute' : 'Today',
      sub: date.toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
    };
  }
  if (diffDays === 1) {
    return {
      label: active === 'de' ? 'Gestern' : 'Yesterday',
      sub: date.toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
    };
  }
  return {
    label: date.toLocaleDateString(locale, {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
    }),
    sub,
  };
}

export function toDateTimeLocalValue(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
