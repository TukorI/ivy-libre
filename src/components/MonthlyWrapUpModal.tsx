import React from 'react';
import { Sparkles, Trophy, Coffee, Heart, CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import { Modal } from './Modal';
import { useWallet } from '../store/useWalletStore';
import { computePeriodStats } from '../utils/math';
import { formatMoney, formatPeriodLabel } from '../utils/format';
import { useT } from '../i18n/translations';

interface MonthlyWrapUpModalProps {
  open: boolean;
  onClose: () => void;
}

export const MonthlyWrapUpModal: React.FC<MonthlyWrapUpModalProps> = ({ open, onClose }) => {
  const { data, period, periodTransactions } = useWallet();
  const { lang } = useT();
  const isDe = lang === 'de';

  const stats = computePeriodStats(periodTransactions, data.accounts, data.settings.currency, data.exchangeRates);
  const hasActivity = periodTransactions.length > 0;
  const savingsRate = stats.income > 0 ? Math.round(((stats.income - stats.expense) / stats.income) * 100) : 0;
  const periodLabel = formatPeriodLabel(period, lang);

  const fmtOpts = {
    showDecimals: data.features.showDecimalNumber,
    hideBalance: data.settings.hideBalance,
  };

  // Respect user-configured support URL without forcing a hardcoded fallback when cleared
  const supportUrl =
    data.settings.supportUrl && /^https?:\/\/.+/i.test(data.settings.supportUrl.trim())
      ? data.settings.supportUrl.trim()
      : null;

  const isPositive = hasActivity && stats.net >= 0;
  const isNegative = hasActivity && stats.net < 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isDe ? `Rückblick & Tipps — ${periodLabel}` : `Financial Wrap-Up — ${periodLabel}`}
      maxWidth="max-w-xl"
    >
      <div className="space-y-5">
        {/* Dynamic Honest Status Banner */}
        <div
          className={`p-4 rounded-xl border flex items-start gap-3.5 ${
            isNegative
              ? 'bg-[#F53D3D]/8 border-[#F53D3D]/30'
              : isPositive
              ? 'bg-gradient-to-r from-[#5C3DF5]/12 via-[#12B880]/12 to-transparent border-[#5C3DF5]/30'
              : 'bg-[#FAFAFC] dark:bg-[#09090A] border-[#EBEBF0] dark:border-[#242428]'
          }`}
        >
          <div
            className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 shadow-sm ${
              isNegative ? 'bg-[#F53D3D]' : isPositive ? 'bg-[#12B880]' : 'bg-[#5C3DF5]'
            }`}
          >
            {isNegative ? (
              <AlertTriangle className="w-5 h-5" />
            ) : isPositive ? (
              <Trophy className="w-5 h-5" />
            ) : (
              <Info className="w-5 h-5" />
            )}
          </div>
          <div className="text-xs space-y-1">
            <p className="font-bold text-sm text-[#09090A] dark:text-[#FAFAFC]">
              {!hasActivity
                ? isDe
                  ? `Noch keine Buchungen für ${periodLabel}`
                  : `No transactions yet for ${periodLabel}`
                : isNegative
                ? isDe
                  ? `Achtung: Ausgaben übersteigen Einnahmen in ${periodLabel}`
                  : `Heads up: Expenses exceed income in ${periodLabel}`
                : isDe
                ? `Starkes Ergebnis in ${periodLabel}!`
                : `Strong surplus in ${periodLabel}!`}
            </p>
            <p className="text-[#74747A]">
              {!hasActivity
                ? isDe
                  ? 'Erfasse deine erste Buchung oder importiere eine Bank-CSV, um deine Sparquote und persönliche Auswertung zu sehen.'
                  : 'Add your first transaction or import a bank CSV to see your savings rate and breakdown.'
                : isDe
                ? `Einnahmen: ${formatMoney(stats.income, data.settings.currency, fmtOpts)} · Ausgaben: ${formatMoney(stats.expense, data.settings.currency, fmtOpts)} · Sparquote: ${savingsRate} %.`
                : `Income: ${formatMoney(stats.income, data.settings.currency, fmtOpts)} · Expenses: ${formatMoney(stats.expense, data.settings.currency, fmtOpts)} · Savings rate: ${savingsRate}%.`}
            </p>
          </div>
        </div>

        {/* Key Metrics Grid */}
        <div className="grid grid-cols-3 gap-3">
          <div className="p-3 rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] text-center">
            <p className="text-[11px] text-[#74747A]">{isDe ? 'Einnahmen' : 'Income'}</p>
            <p className="mt-1 text-sm sm:text-base font-bold font-mono tabular-nums text-[#12B880]">
              +{formatMoney(stats.income, data.settings.currency, fmtOpts)}
            </p>
          </div>
          <div className="p-3 rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] text-center">
            <p className="text-[11px] text-[#74747A]">{isDe ? 'Ausgaben' : 'Expenses'}</p>
            <p className="mt-1 text-sm sm:text-base font-bold font-mono tabular-nums text-[#09090A] dark:text-[#FAFAFC]">
              -{formatMoney(stats.expense, data.settings.currency, fmtOpts)}
            </p>
          </div>
          <div className="p-3 rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] text-center">
            <p className="text-[11px] text-[#74747A]">{isDe ? 'Netto' : 'Net'}</p>
            <p className={`mt-1 text-sm sm:text-base font-bold font-mono tabular-nums ${stats.net >= 0 ? 'text-[#12B880]' : 'text-[#F53D3D]'}`}>
              {formatMoney(stats.net, data.settings.currency, { ...fmtOpts, showSign: true })}
            </p>
          </div>
        </div>

        {/* Smart Financial Tips */}
        <div className="space-y-2.5">
          <p className="text-xs font-bold text-[#09090A] dark:text-[#FAFAFC] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#5C3DF5]" />
            {isDe ? 'Praktische DACH-Finanztipps' : 'Practical Financial Tips'}
          </p>
          <div className="space-y-2 text-xs">
            <div className="p-3 rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-[#FAFAFC] dark:bg-[#09090A] flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#12B880] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-[#09090A] dark:text-[#FAFAFC]">
                  {isDe ? 'Notgroschen-Ziel im Blick' : 'Emergency Fund Target'}
                </p>
                <p className="text-[#74747A] mt-0.5">
                  {isDe
                    ? `Dein Pufferziel liegt bei ${formatMoney(data.settings.bufferAmount, data.settings.currency, fmtOpts)}. Halte idealerweise 3 Monatsausgaben auf einem separaten Tagesgeldkonto.`
                    : `Your buffer goal is set to ${formatMoney(data.settings.bufferAmount, data.settings.currency, fmtOpts)}. Aim for 3 months of expenses in a separate high-yield account.`}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-[#FAFAFC] dark:bg-[#09090A] flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#12B880] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-[#09090A] dark:text-[#FAFAFC]">
                  {isDe ? 'Steuer-Tags & Belege sammeln' : 'Tag Tax-Deductible Items'}
                </p>
                <p className="text-[#74747A] mt-0.5">
                  {isDe
                    ? 'Markiere absetzbare Ausgaben mit #steuer oder #werbungskosten und exportiere am Jahresende alle Belege mit 1 Klick als ZIP-Steuerpaket unter Buchungen.'
                    : 'Tag deductible expenses with #tax and export your full ZIP tax package with all receipts in one click from Transactions.'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Optional Support Banner (only rendered when supportUrl is set) */}
        {supportUrl && (
          <div className="p-4 rounded-xl border border-[#12B880]/30 bg-gradient-to-br from-[#12B880]/10 via-transparent to-transparent space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-[#12B880] text-white flex items-center justify-center font-bold">
                <Heart className="w-4 h-4 fill-white" />
              </span>
              <div>
                <p className="text-xs font-bold text-[#09090A] dark:text-[#FAFAFC]">
                  {isDe ? 'Unterstütze freie Open-Source Software (FOSS)' : 'Support Independent Open Source (FOSS)'}
                </p>
                <p className="text-[11px] text-[#12B880] font-medium">
                  {isDe ? 'Keine Werbung, kein Abo, 100 % Privatsphäre.' : 'No ads, no subscription, 100% privacy.'}
                </p>
              </div>
            </div>
            <div className="pt-1">
              <a
                href={supportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-[#12B880] text-white hover:bg-[#0F9E6C] transition-colors shadow-xs"
              >
                <Coffee className="w-4 h-4" />
                {isDe ? 'Kaffee ausgeben / Unterstützen' : 'Buy Us a Coffee / Support'}
              </a>
            </div>
          </div>
        )}

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-lg text-xs font-bold bg-[#5C3DF5] text-white hover:bg-[#4D33CC]"
          >
            {isDe ? 'Schließen' : 'Close'}
          </button>
        </div>
      </div>
    </Modal>
  );
};
