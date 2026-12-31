import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Upload, CheckCircle2, ArrowLeftRight } from 'lucide-react';
import { useWallet } from '../store/useWalletStore';
import { BANK_CSV_PRESETS, importTransactionsFromCsv, type CsvPresetId } from '../utils/csv';
import { formatMoney, formatShortDate } from '../utils/format';
import { Modal } from './Modal';

interface BankCsvImportModalProps {
  open: boolean;
  onClose: () => void;
}

export const BankCsvImportModal: React.FC<BankCsvImportModalProps> = ({ open, onClose }) => {
  const { data, bulkImportTransactions, notify } = useWallet();
  const lang = data.settings.language === 'de' ? 'de' : 'en';
  const [preset, setPreset] = useState<CsvPresetId>('auto');
  const [targetAccountId, setTargetAccountId] = useState('');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [detectInternalTransfers, setDetectInternalTransfers] = useState(true);
  const [rawCsv, setRawCsv] = useState('');
  const [filename, setFilename] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // Keep targetAccountId synced when modal opens or accounts are created
  useEffect(() => {
    if (open && (!targetAccountId || !data.accounts.some((a) => a.id === targetAccountId))) {
      setTargetAccountId(data.accounts[0]?.id ?? '');
    }
  }, [open, targetAccountId, data.accounts]);

  const accMap = useMemo(() => new Map(data.accounts.map((a) => [a.id, a])), [data.accounts]);

  const preview = useMemo(() => {
    if (!rawCsv.trim()) return null;
    return importTransactionsFromCsv(rawCsv, data.accounts, data.categories, data.settings.currency, {
      preset,
      targetAccountId,
      skipDuplicates,
      detectInternalTransfers,
      existingTransactions: data.transactions,
      rules: data.categoryRules,
    });
  }, [
    rawCsv,
    preset,
    targetAccountId,
    skipDuplicates,
    detectInternalTransfers,
    data.accounts,
    data.categories,
    data.settings.currency,
    data.transactions,
    data.categoryRules,
  ]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFilename(file.name);
    const text = await file.text();
    setRawCsv(text);
  };

  const handleConfirmImport = () => {
    if (!preview || preview.transactions.length === 0) return;
    bulkImportTransactions(preview.transactions, preview.newAccounts, preview.newCategories);
    notify(
      lang === 'de'
        ? `${preview.transactions.length} Buchungen importiert (${preview.autoCategorizedCount} auto-kategorisiert, ${preview.detectedTransfersCount} Umbuchungen, ${preview.duplicateCount} Duplikate übersprungen)`
        : `Imported ${preview.transactions.length} entries (${preview.autoCategorizedCount} auto-categorized, ${preview.detectedTransfersCount} transfers, ${preview.duplicateCount} duplicates skipped)`,
      'success'
    );
    setRawCsv('');
    setFilename('');
    onClose();
  };

  const selectedPresetMeta = BANK_CSV_PRESETS.find((p) => p.id === preset);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={lang === 'de' ? 'Bank-CSV Import & Auto-Kategorisierung' : 'Bank CSV Import & Auto-Categorization'}
      maxWidth="max-w-xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              {lang === 'de' ? 'Bank / CSV-Vorlage' : 'Bank / CSV Preset'}
            </label>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as CsvPresetId)}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
            >
              {BANK_CSV_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            {selectedPresetMeta && (
              <p className="mt-1 text-[11px] text-[#74747A]">{selectedPresetMeta.hint}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              {lang === 'de' ? 'Zielkonto' : 'Target Account'}
            </label>
            <select
              value={targetAccountId}
              onChange={(e) => setTargetAccountId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
            >
              {data.accounts.length === 0 ? (
                <option value="">{lang === 'de' ? 'Neues Hauptkonto anlegen' : 'Auto-create Main Account'}</option>
              ) : (
                data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={skipDuplicates}
              onChange={(e) => setSkipDuplicates(e.target.checked)}
              className="w-4 h-4 accent-[#5C3DF5]"
            />
            <span>
              {lang === 'de'
                ? 'Bereits vorhandene Duplikate automatisch überspringen'
                : 'Skip duplicate transactions already in your wallet'}
            </span>
          </label>
          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={detectInternalTransfers}
              onChange={(e) => setDetectInternalTransfers(e.target.checked)}
              className="w-4 h-4 accent-[#5C3DF5]"
            />
            <span>
              {lang === 'de'
                ? 'Interne Umbuchungen zwischen eigenen Konten automatisch erkennen'
                : 'Auto-detect internal transfers between your own accounts'}
            </span>
          </label>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
          >
            <Upload className="w-4 h-4" />
            {filename
              ? `${lang === 'de' ? 'Gewählt' : 'Selected'}: ${filename}`
              : lang === 'de'
              ? 'CSV-Datei auswählen'
              : 'Choose CSV File'}
          </button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={handleFile} className="hidden" />
          <span className="text-xs text-[#74747A]">{lang === 'de' ? 'oder CSV einfügen' : 'or paste CSV below'}</span>
        </div>

        <textarea
          rows={4}
          value={rawCsv}
          onChange={(e) => setRawCsv(e.target.value)}
          placeholder={lang === 'de' ? 'Bank-CSV-Inhalt hier einfügen…' : 'Paste bank CSV content here...'}
          className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-xs font-mono"
        />

        {preview && (
          <div className="rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-[#FAFAFC] dark:bg-[#09090A] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-[#12B880]">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {lang === 'de' ? 'Erkannt' : 'Detected'}:{' '}
                  {BANK_CSV_PRESETS.find((p) => p.id === preview.detectedPreset)?.label ?? preview.detectedPreset}
                </span>
              </div>
              <span className="font-mono tabular-nums text-[#74747A]">
                {preview.transactions.length} {lang === 'de' ? 'bereit' : 'ready'} · {preview.autoCategorizedCount} auto ·{' '}
                {preview.detectedTransfersCount} {lang === 'de' ? 'Umbuch.' : 'transfers'} · {preview.duplicateCount}{' '}
                {lang === 'de' ? 'Duplikate' : 'dups'}
              </span>
            </div>

            {preview.headers.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {preview.headers.slice(0, 8).map((h, i) => (
                  <span
                    key={`${h}-${i}`}
                    className="px-1.5 py-0.5 rounded bg-[#EBEBF0]/70 dark:bg-[#1C1C1F] text-[10px] font-mono text-[#74747A]"
                  >
                    {h}
                  </span>
                ))}
              </div>
            )}

            {preview.transactions.length > 0 && (
              <div className="divide-y divide-[#EBEBF0] dark:divide-[#242428] max-h-44 overflow-y-auto">
                {preview.transactions.slice(0, 8).map((t) => {
                  const cat = t.categoryId ? data.categories.find((c) => c.id === t.categoryId) : undefined;
                  const acc = accMap.get(t.accountId) ?? preview.newAccounts.find((a) => a.id === t.accountId);
                  return (
                    <div key={t.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold truncate text-[#09090A] dark:text-[#FAFAFC] flex items-center gap-1.5">
                          {t.type === 'TRANSFER' && <ArrowLeftRight className="w-3 h-3 text-[#5C3DF5] shrink-0" />}
                          <span className="truncate">
                            {t.title || (lang === 'de' ? 'Importierte Buchung' : 'Imported entry')}
                          </span>
                        </p>
                        <p className="text-[11px] text-[#74747A]">
                          {formatShortDate(t.dateTime, lang)} · {acc?.name ?? (lang === 'de' ? 'Konto' : 'Account')}
                          {t.type === 'TRANSFER'
                            ? ` → ${accMap.get(t.toAccountId ?? '')?.name ?? ''}`
                            : cat
                            ? ` · ${cat.name}`
                            : lang === 'de'
                            ? ' · Unkategorisiert'
                            : ' · Uncategorized'}
                        </p>
                      </div>
                      <span
                        className={`font-mono tabular-nums font-bold shrink-0 ${
                          t.type === 'INCOME'
                            ? 'text-[#12B880]'
                            : t.type === 'TRANSFER'
                            ? 'text-[#5C3DF5]'
                            : 'text-[#09090A] dark:text-[#FAFAFC]'
                        }`}
                      >
                        {t.type === 'INCOME' ? '+' : t.type === 'EXPENSE' ? '-' : ''}
                        {formatMoney(t.amount, acc?.currency ?? data.settings.currency, {
                          showDecimals: data.features.showDecimalNumber,
                          lang,
                        })}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-[#EBEBF0] dark:border-[#2A2A2E]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-[#74747A] hover:bg-[#EBEBF0]/70 dark:hover:bg-[#232327]"
          >
            {lang === 'de' ? 'Abbrechen' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={!preview || preview.transactions.length === 0}
            onClick={handleConfirmImport}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {lang === 'de'
              ? `${preview?.transactions.length ?? 0} Buchungen importieren`
              : `Import ${preview?.transactions.length ?? 0} Transactions`}
          </button>
        </div>
      </div>
    </Modal>
  );
};
