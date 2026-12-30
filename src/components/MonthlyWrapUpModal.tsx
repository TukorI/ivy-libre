import React from 'react';
import { Sparkles, Trophy, Coffee, ArrowRight, ShieldCheck, Heart, TrendingUp, CheckCircle2 } from 'lucide-react';
import { Modal } from './Modal';
import { useWallet } from '../store/useWalletStore';
import { computePeriodStats } from '../utils/math';
import { formatMoney } from '../utils/format';
import { useT } from '../i18n/translations';

interface MonthlyWrapUpModalProps {
  open: boolean;
  onClose: () => void;
}

export const MonthlyWrapUpModal: React.FC<MonthlyWrapUpModalProps> = ({ open, onClose }) => {
  const { data, periodTransactions } = useWallet();
  const { lang } = useT();
  const isDe = lang === 'de';

  const stats = computePeriodStats(periodTransactions, data.accounts, data.settings.currency, data.exchangeRates);
  const savingsRate = stats.income > 0 ? Math.max(0, Math.round(((stats.income - stats.expense) / stats.income) * 100)) : 0;

  const supportUrl =
    data.settings.supportUrl && /^https?:\/\/.+/i.test(data.settings.supportUrl.trim())
      ? data.settings.supportUrl.trim()
      : 'https://buymeacoffee.com/tukori';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isDe ? '🏆 Dein Monatsrückblick & Spar-Erfolgsstory' : '🏆 Monthly Financial Wrap-Up'}
      maxWidth="max-w-xl"
    >
      <div className="space-y-5">
        {/* Banner */}
        <div className="p-4 rounded-xl bg-gradient-to-r from-[#5C3DF5]/15 via-[#12B880]/15 to-transparent border border-[#5C3DF5]/30 flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#5C3DF5] text-white flex items-center justify-center shrink-0 shadow-sm">
            <Trophy className="w-5 h-5" />
          </div>
          <div className="text-xs space-y-1">
            <p className="font-bold text-sm text-[#09090A] dark:text-[#FAFAFC]">
              {isDe ? 'Starke Finanzkontrolle ohne Tracking!' : 'Strong financial discipline without tracking!'}
            </p>
            <p className="text-[#74747A]">
              {isDe
                ? `Du hast diesen Monat ${formatMoney(stats.income, data.settings.currency)} eingenommen und ${formatMoney(stats.expense, data.settings.currency)} ausgegeben. Sparquote: ${savingsRate}%!`
                : `You earned ${formatMoney(stats.income, data.settings.currency)} and spent ${formatMoney(stats.expense, data.settings.currency)} this period. Savings rate: ${savingsRate}%!`}
            </p>
          </div>
        </div>

        {/* Key Metrics Grid */}
        <div className="grid grid-cols-3 gap-3">
          <div className="p-3 rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] text-center">
            <p className="text-[11px] text-[#74747A]">{isDe ? 'Einnahmen' : 'Income'}</p>
            <p className="mt-1 text-sm sm:text-base font-bold font-mono tabular-nums text-[#12B880]">
              +{formatMoney(stats.income, data.settings.currency, { showDecimals: false })}
            </p>
          </div>
          <div className="p-3 rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] text-center">
            <p className="text-[11px] text-[#74747A]">{isDe ? 'Ausgaben' : 'Expenses'}</p>
            <p className="mt-1 text-sm sm:text-base font-bold font-mono tabular-nums text-[#09090A] dark:text-[#FAFAFC]">
              -{formatMoney(stats.expense, data.settings.currency, { showDecimals: false })}
            </p>
          </div>
          <div className="p-3 rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] text-center">
            <p className="text-[11px] text-[#74747A]">{isDe ? 'Netto Ersparnis' : 'Net Savings'}</p>
            <p className={`mt-1 text-sm sm:text-base font-bold font-mono tabular-nums ${stats.net >= 0 ? 'text-[#12B880]' : 'text-[#F53D3D]'}`}>
              {formatMoney(stats.net, data.settings.currency, { showDecimals: false, showSign: true })}
            </p>
          </div>
        </div>

        {/* DACH Smart Financial Coach Tips */}
        <div className="space-y-2.5">
          <p className="text-xs font-bold text-[#09090A] dark:text-[#FAFAFC] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#5C3DF5]" />
            {isDe ? 'Intelligente DACH-Spartipps für dich' : 'Smart DACH Financial Tips'}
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
                    ? `Dein Pufferziel liegt bei ${formatMoney(data.settings.bufferAmount, data.settings.currency)}. Versuche, 3 Monatsausgaben als Notgroschen auf einem verzinsten Tagesgeldkonto (z. B. Trade Republic, Scalable, Neon, VIAC) zu halten.`
                    : `Your buffer goal is set to ${formatMoney(data.settings.bufferAmount, data.settings.currency)}. Keep 3 months of expenses in a high-yield savings account.`}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-[#FAFAFC] dark:bg-[#09090A] flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#12B880] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-[#09090A] dark:text-[#FAFAFC]">
                  {isDe ? 'Fixkosten-Check (50-30-20 Regel)' : 'Fixed Cost Audit'}
                </p>
                <p className="text-[#74747A] mt-0.5">
                  {isDe
                    ? 'Vergleiche jährlich Strom, Internet, Mobilfunk (Magenta, A1, Swisscom, Verivox/Durchblicker) und Versicherungen, um versteckte Einsparpotenziale von über 500 € pro Jahr zu nutzen.'
                    : 'Review utility contracts and subscriptions annually to optimize fixed costs and boost annual savings.'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Open Source & Donation Call */}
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
                {isDe ? 'Keine Werbung, kein Abo, 100% Privatsphäre.' : 'No ads, no subscription, 100% privacy.'}
              </p>
            </div>
          </div>
          <p className="text-xs text-[#74747A] leading-relaxed">
            {isDe
              ? 'Wenn dir Ivy Libre hilft, deine Finanzen stressfrei und ohne Datenverkauf zu managen, freuen wir uns riesig über einen kleinen Kaffeebons-Support oder eine Weiterempfehlung an Freunde!'
              : 'If Ivy Libre helps you manage your finances stress-free and privately, consider buying us a coffee or sharing it with friends!'}
          </p>
          <div className="pt-1">
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold bg-[#12B880] text-white hover:bg-[#0F9E6C] transition-colors shadow-xs"
            >
              <Coffee className="w-4 h-4" />
              {isDe ? 'Kaffee ausgeben / Spenden' : 'Buy Us a Coffee / Donate'}
            </a>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-lg text-xs font-bold bg-[#5C3DF5] text-white hover:bg-[#4D33CC]"
          >
            {isDe ? 'Schließen & weiter sparen' : 'Close & Keep Saving'}
          </button>
        </div>
      </div>
    </Modal>
  );
};
