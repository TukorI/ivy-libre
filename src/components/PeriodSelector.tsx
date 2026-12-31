import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useWallet } from '../store/useWalletStore';
import { useT } from '../i18n/translations';
import { formatPeriodLabel } from '../utils/format';

export const PeriodSelector: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { period, setPeriod, shiftPeriod } = useWallet();
  const { t, lang } = useT();
  const isDe = lang === 'de';

  const modeLabels: Record<'month' | 'year' | 'all', string> = {
    month: t('month_label'),
    year: t('year_label'),
    all: t('all_label'),
  };

  return (
    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
      <div className="inline-flex items-center rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] p-0.5">
        <button
          type="button"
          onClick={() => shiftPeriod(-1)}
          disabled={period.mode === 'all'}
          aria-label={isDe ? 'Vorheriger Zeitraum' : 'Previous period'}
          className="p-1.5 rounded-md text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#232327] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="px-2 sm:px-3 text-xs sm:text-sm font-semibold tabular-nums whitespace-nowrap min-w-[96px] sm:min-w-[120px] text-center">
          {formatPeriodLabel(period, lang)}
        </span>
        <button
          type="button"
          onClick={() => shiftPeriod(1)}
          disabled={period.mode === 'all'}
          aria-label={isDe ? 'Nächster Zeitraum' : 'Next period'}
          className="p-1.5 rounded-md text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#232327] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {!compact && (
        <div className="inline-flex items-center rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F] p-0.5 text-[11px] sm:text-xs font-medium">
          {(['month', 'year', 'all'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setPeriod((p) => ({ ...p, mode }))}
              className={`px-2 sm:px-2.5 py-1 rounded-md whitespace-nowrap transition-colors ${
                period.mode === mode
                  ? 'bg-white dark:bg-[#2E2E33] text-[#09090A] dark:text-[#FAFAFC] shadow-xs'
                  : 'text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]'
              }`}
            >
              {modeLabels[mode]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
