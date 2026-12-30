import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useT } from '../i18n/translations';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t, lang } = useT();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          compact
            ? 'w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold text-[#5C3DF5] bg-[#5C3DF5]/10 hover:bg-[#5C3DF5]/15 transition-colors'
            : 'inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] transition-colors'
        }
      >
        <span>{t('install_app')}</span>
        <Download className="w-3.5 h-3.5 shrink-0" />
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold text-[#5C3DF5] bg-[#5C3DF5]/10 hover:bg-[#5C3DF5]/15 transition-colors'
              : 'inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]'
          }
        >
          <span>{t('install_ios')}</span>
          <Download className="w-3.5 h-3.5 shrink-0" />
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-xl bg-white dark:bg-[#141416] border border-[#EBEBF0] dark:border-[#2A2A2E] p-5 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
                {lang === 'de' ? 'Auf iPhone / iPad installieren' : 'Install on iPhone / iPad'}
              </h3>
              <p className="mt-2 text-xs text-[#74747A] leading-relaxed">
                {lang === 'de' ? (
                  <>
                    1. Tippe unten in Safari auf <strong>Teilen</strong>.<br />
                    2. Wähle <strong>Zum Home-Bildschirm</strong>.
                  </>
                ) : (
                  <>
                    1. Tap the <strong>Share</strong> button in Safari toolbar.<br />
                    2. Tap <strong>Add to Home Screen</strong>.
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-[#5C3DF5] py-2 text-xs font-semibold text-white hover:bg-[#4D33CC]"
              >
                OK
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
