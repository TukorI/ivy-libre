import React, { useMemo, useRef, useState } from 'react';
import { Upload, CheckCircle2 } from 'lucide-react';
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
  const [preset, setPreset] = useState<CsvPresetId>('auto');
  const [targetAccountId, setTargetAccountId] = useState(data.accounts[0]?.id ?? '');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [rawCsv, setRawCsv] = useState('');
  const [filename, setFilename] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(() => {
    if (!rawCsv.trim()) return null;
    return importTransactionsFromCsv(rawCsv, data.accounts, data.categories, data.settings.currency, {
      preset,
      targetAccountId,
      skipDuplicates,
      existingTransactions: data.transactions,
      rules: data.categoryRules,
    });
  }, [rawCsv, preset, targetAccountId, skipDuplicates, data.accounts, data.categories, data.settings.currency, data.transactions, data.categoryRules]);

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
      `Imported ${preview.transactions.length} entries (${preview.autoCategorizedCount} auto-categorized, ${preview.duplicateCount} duplicates skipped)`,
      'success'
    );
    setRawCsv('');
    setFilename('');
    onClose();
  };

  const selectedPresetMeta = BANK_CSV_PRESETS.find((p) => p.id === preset);

  return (
    <Modal open={open} onClose={onClose} title="Bank CSV Import & Auto-Categorization" maxWidth="max-w-xl">
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">Bank / CSV Preset</label>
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
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">Target Account (if not in CSV)</label>
            <select
              value={targetAccountId}
              onChange={(e) => setTargetAccountId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
            >
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={skipDuplicates}
            onChange={(e) => setSkipDuplicates(e.target.checked)}
            className="w-4 h-4 accent-[#5C3DF5]"
          />
          <span>Skip duplicate transactions already in your wallet</span>
        </label>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
          >
            <Upload className="w-4 h-4" />
            {filename ? `Selected: ${filename}` : 'Choose CSV File'}
          </button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={handleFile} className="hidden" />
          <span className="text-xs text-[#74747A]">or paste CSV below</span>
        </div>

        <textarea
          rows={4}
          value={rawCsv}
          onChange={(e) => setRawCsv(e.target.value)}
          placeholder="Paste bank CSV content here..."
          className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-xs font-mono"
        />

        {preview && (
          <div className="rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-[#FAFAFC] dark:bg-[#09090A] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-[#12B880]">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  Detected: {BANK_CSV_PRESETS.find((p) => p.id === preview.detectedPreset)?.label ?? preview.detectedPreset}
                </span>
              </div>
              <span className="font-mono tabular-nums text-[#74747A]">
                {preview.transactions.length} ready · {preview.autoCategorizedCount} auto-categorized ·{' '}
                {preview.duplicateCount} duplicates skipped
              </span>
            </div>

            {preview.transactions.length > 0 && (
              <div className="divide-y divide-[#EBEBF0] dark:divide-[#242428] max-h-40 overflow-y-auto">
                {preview.transactions.slice(0, 6).map((t) => {
                  const cat = t.categoryId ? data.categories.find((c) => c.id === t.categoryId) : undefined;
                  return (
                    <div key={t.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold truncate text-[#09090A] dark:text-[#FAFAFC]">
                          {t.title || 'Imported entry'}
                        </p>
                        <p className="text-[11px] text-[#74747A]">
                          {formatShortDate(t.dateTime)}
                          {cat ? ` · ${cat.name}` : ' · Uncategorized'}
                        </p>
                      </div>
                      <span
                        className={`font-mono tabular-nums font-bold shrink-0 ${
                          t.type === 'INCOME' ? 'text-[#12B880]' : 'text-[#09090A] dark:text-[#FAFAFC]'
                        }`}
                      >
                        {t.type === 'INCOME' ? '+' : '-'}
                        {formatMoney(t.amount, data.settings.currency, {
                          showDecimals: data.features.showDecimalNumber,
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
            Cancel
          </button>
          <button
            type="button"
            disabled={!preview || preview.transactions.length === 0}
            onClick={handleConfirmImport}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Import {preview?.transactions.length ?? 0} Transactions
          </button>
        </div>
      </div>
    </Modal>
  );
};
