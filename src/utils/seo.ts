import type { AppScreen } from '../types';
import type { AppLanguage } from '../i18n/translations';

const SCREEN_TITLES: Record<AppLanguage, Record<AppScreen, string>> = {
  de: {
    home: 'Ivy Libre — Kostenloses Haushaltsbuch (DE / AT / CH)',
    accounts: 'Konten — Ivy Libre Haushaltsbuch',
    transactions: 'Buchungen — Ivy Libre Haushaltsbuch',
    analytics: 'Analysen & Berichte — Ivy Libre Haushaltsbuch',
    budgets: 'Budgets & Rollover — Ivy Libre Haushaltsbuch',
    goals: 'Spartöpfe & Sparziele — Ivy Libre Haushaltsbuch',
    categories: 'Kategorien & Regeln — Ivy Libre Haushaltsbuch',
    loans: 'Darlehen & WG-Split — Ivy Libre Haushaltsbuch',
    planned: 'Fixkosten & Abos — Ivy Libre Haushaltsbuch',
    'exchange-rates': 'Wechselkurse — Ivy Libre Haushaltsbuch',
    sync: 'E2EE WebDAV-Sync — Ivy Libre Haushaltsbuch',
    settings: 'Einstellungen — Ivy Libre Haushaltsbuch',
  },
  en: {
    home: 'Ivy Libre — Free & Privacy-First Personal Finance',
    accounts: 'Accounts — Ivy Libre',
    transactions: 'Transactions — Ivy Libre',
    analytics: 'Analytics & Reports — Ivy Libre',
    budgets: 'Budgets & Rollover — Ivy Libre',
    goals: 'Saving Goals — Ivy Libre',
    categories: 'Categories & Rules — Ivy Libre',
    loans: 'Loans & Shared Splits — Ivy Libre',
    planned: 'Planned Payments & Subscriptions — Ivy Libre',
    'exchange-rates': 'Exchange Rates — Ivy Libre',
    sync: 'E2EE WebDAV Sync — Ivy Libre',
    settings: 'Settings — Ivy Libre',
  },
};

const DESCRIPTIONS: Record<AppLanguage, string> = {
  de: 'Kostenloses, tracking-freies Haushaltsbuch für DE, AT & CH: Offline-PWA, Bank-CSV-Import, GiroCode/Beleg-OCR, Budgets & E2EE-Sync. 100 % lokal im Browser.',
  en: 'Free, open-source and tracking-free personal finance app: offline PWA, bank CSV import, receipt OCR/QR scanner, budgets & E2EE WebDAV sync.',
};

function setMetaAttr(selector: string, attr: string, value: string) {
  const el = document.querySelector(selector);
  if (el) el.setAttribute(attr, value);
}

export function syncDocumentSeo(screen: AppScreen, lang: AppLanguage) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const title = SCREEN_TITLES[lang][screen] ?? SCREEN_TITLES[lang].home;
  const description = DESCRIPTIONS[lang];
  const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
  const ogImageUrl = `${window.location.origin}/og-preview.jpg`;

  document.documentElement.lang = lang;
  document.title = title;

  setMetaAttr('meta[name="description"]', 'content', description);
  setMetaAttr('link[rel="canonical"]', 'href', canonicalUrl);
  setMetaAttr('meta[property="og:url"]', 'content', canonicalUrl);
  setMetaAttr('meta[property="og:title"]', 'content', title);
  setMetaAttr('meta[property="og:description"]', 'content', description);
  setMetaAttr('meta[property="og:image"]', 'content', ogImageUrl);
  setMetaAttr('meta[name="twitter:title"]', 'content', title);
  setMetaAttr('meta[name="twitter:description"]', 'content', description);
  setMetaAttr('meta[name="twitter:image"]', 'content', ogImageUrl);
}
