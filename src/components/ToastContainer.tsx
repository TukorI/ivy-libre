import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useWallet } from '../store/useWalletStore';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useWallet();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-center gap-3 px-4 py-2.5 rounded-lg text-xs font-semibold shadow-lg border transition-all ${
            t.tone === 'success'
              ? 'bg-[#09090A] text-white border-[#12B880]/40 dark:bg-[#1C1C1F]'
              : t.tone === 'error'
              ? 'bg-[#F53D3D] text-white border-[#CC3333]'
              : 'bg-white text-[#09090A] border-[#EBEBF0] dark:bg-[#1C1C1F] dark:text-[#FAFAFC] dark:border-[#303033]'
          }`}
        >
          <span>{t.text}</span>
          {t.action && (
            <button
              type="button"
              onClick={() => {
                t.action?.onClick();
                dismissToast(t.id);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#5C3DF5] text-white hover:bg-[#4D33CC] transition-colors shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              {t.action.label}
            </button>
          )}
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss notification"
            className="opacity-60 hover:opacity-100 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
