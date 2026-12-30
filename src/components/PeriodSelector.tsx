import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useWallet } from '../store/useWalletStore';
import { formatPeriodLabel } from '../utils/format';

export const PeriodSelector: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { period, setPeriod, shiftPeriod } = useWallet();

  return (
    <div className="flex items-center gap-2">
      <div className="inline-flex items-center rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] p-0.5">
        <button
          type="button"
          onClick={() => shiftPeriod(-1)}
          disabled={period.mode === 'all'}
          aria-label="Previous period"
          className="p-1.5 rounded-md text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#232327] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="px-3 text-sm font-semibold tabular-nums whitespace-nowrap min-w-[120px] text-center">
          {formatPeriodLabel(period)}
        </span>
        <button
          type="button"
          onClick={() => shiftPeriod(1)}
          disabled={period.mode === 'all'}
          aria-label="Next period"
          className="p-1.5 rounded-md text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#232327] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {!compact && (
        <div className="hidden sm:inline-flex items-center rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F] p-0.5 text-xs font-medium">
          {(['month', 'year', 'all'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setPeriod((p) => ({ ...p, mode }))}
              className={`px-2.5 py-1 rounded-md capitalize whitespace-nowrap transition-colors ${
                period.mode === mode
                  ? 'bg-white dark:bg-[#2E2E33] text-[#09090A] dark:text-[#FAFAFC] shadow-xs'
                  : 'text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]'
              }`}
            >
              {mode === 'all' ? 'All' : mode}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
