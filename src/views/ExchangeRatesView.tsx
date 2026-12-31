import React, { useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useWallet } from '../store/useWalletStore';
import { useT } from '../i18n/translations';

export const ExchangeRatesView: React.FC = () => {
  const { data, upsertExchangeRate, deleteExchangeRate, syncExchangeRates } = useWallet();
  const { lang } = useT();
  const isDe = lang === 'de';

  const [syncing, setSyncing] = useState(false);
  const [baseCurrency, setBaseCurrency] = useState('EUR');
  const [currency, setCurrency] = useState('');
  const [rate, setRate] = useState('');

  const handleSync = async () => {
    setSyncing(true);
    await syncExchangeRates();
    setSyncing(false);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(rate);
    if (!currency.trim() || !Number.isFinite(num) || num <= 0) return;
    upsertExchangeRate({
      baseCurrency: baseCurrency.trim().toUpperCase(),
      currency: currency.trim().toUpperCase(),
      rate: num,
      manualOverride: true,
    });
    setCurrency('');
    setRate('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">
            {isDe ? 'Wechselkurse' : 'Exchange Rates'}
          </h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            {isDe
              ? 'Offline-first Kurse. Der Online-Abgleich läuft nur, wenn du auf Aktualisieren klickst.'
              : 'Offline-first rates. Online sync only runs when you click Sync.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleSync}
          disabled={syncing}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] disabled:opacity-60 whitespace-nowrap self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? (isDe ? 'Lade Kurse…' : 'Syncing...') : isDe ? 'EUR-Kurse abrufen' : 'Sync EUR Rates'}
        </button>
      </div>

      {/* Add / Override Rate */}
      <form
        onSubmit={handleAdd}
        className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
      >
        <div className="sm:col-span-3">
          <label className="block text-xs font-medium text-[#74747A] mb-1">
            {isDe ? 'Basis' : 'Base'}
          </label>
          <input
            type="text"
            maxLength={6}
            value={baseCurrency}
            onChange={(e) => setBaseCurrency(e.target.value.toUpperCase())}
            className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono uppercase"
          />
        </div>
        <div className="sm:col-span-3">
          <label className="block text-xs font-medium text-[#74747A] mb-1">
            {isDe ? 'Zielwährung' : 'Target Currency'}
          </label>
          <input
            type="text"
            required
            maxLength={6}
            value={currency}
            onChange={(e) => setCurrency(e.target.value.toUpperCase())}
            placeholder={isDe ? 'z.B. CHF' : 'e.g. NOK'}
            className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono uppercase"
          />
        </div>
        <div className="sm:col-span-4">
          <label className="block text-xs font-medium text-[#74747A] mb-1">
            {isDe ? '1 Basis entspricht' : '1 Base equals'}
          </label>
          <input
            type="number"
            required
            min="0.0001"
            step="any"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            placeholder="1.0850"
            className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tabular-nums"
          />
        </div>
        <div className="sm:col-span-2">
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold bg-[#09090A] dark:bg-[#FAFAFC] text-white dark:text-[#09090A] hover:opacity-90"
          >
            <Plus className="w-3.5 h-3.5" />
            {isDe ? 'Kurs speichern' : 'Save Rate'}
          </button>
        </div>
      </form>

      {/* Rates Table */}
      <div className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#EBEBF0] dark:border-[#242428] text-left text-xs text-[#74747A]">
                <th className="py-3 px-4 font-semibold">{isDe ? 'Währungspaar' : 'Pair'}</th>
                <th className="py-3 px-4 font-semibold">{isDe ? 'Quelle' : 'Source'}</th>
                <th className="py-3 px-4 font-semibold text-right">{isDe ? 'Kurs' : 'Rate'}</th>
                <th className="py-3 px-4 font-semibold text-right w-16">{isDe ? 'Aktion' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBEBF0] dark:divide-[#242428]">
              {data.exchangeRates.map((r) => (
                <tr key={`${r.baseCurrency}:${r.currency}`} className="hover:bg-[#EBEBF0]/30 dark:hover:bg-[#1C1C1F]/60">
                  <td className="py-3 px-4 font-semibold font-mono text-[#09090A] dark:text-[#FAFAFC]">
                    1 {r.baseCurrency} → {r.currency}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#74747A]">
                    {r.manualOverride ? (isDe ? 'Manuell überschrieben' : 'Manual override') : isDe ? 'Abgerufener Feed' : 'Synced feed'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold">
                    <input
                      key={`${r.baseCurrency}:${r.currency}:${r.rate}`}
                      type="number"
                      step="any"
                      min="0.0001"
                      defaultValue={r.rate}
                      onBlur={(e) => {
                        const val = parseFloat(e.target.value);
                        if (Number.isFinite(val) && val > 0 && val !== r.rate) {
                          upsertExchangeRate({ ...r, rate: val, manualOverride: true });
                        }
                      }}
                      className="w-28 text-right px-2 py-1 rounded border border-transparent hover:border-[#EBEBF0] dark:hover:border-[#2A2A2E] focus:border-[#5C3DF5] bg-transparent focus:outline-none"
                    />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => deleteExchangeRate(r.baseCurrency, r.currency)}
                      aria-label={isDe ? `${r.currency} Kurs löschen` : `Delete ${r.currency} rate`}
                      className="p-1.5 rounded text-[#74747A] hover:text-[#F53D3D]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
