import React, { useMemo, useState } from 'react';
import { CheckSquare, Download, FileArchive, Plus, Printer, Search, Trash2, Upload, X } from 'lucide-react';
import type { Transaction, TransactionType } from '../types';
import { useWallet } from '../store/useWalletStore';
import { computePeriodStats } from '../utils/math';
import { formatMoney, formatPeriodLabel } from '../utils/format';
import { downloadFile, exportTransactionsToCsv } from '../utils/csv';
import { exportDachTaxPackageZip, generatePrintableFinancialReport } from '../utils/pdf';
import { PeriodSelector } from '../components/PeriodSelector';
import { TransactionList } from '../components/TransactionList';
import { BankCsvImportModal } from '../components/BankCsvImportModal';
import { useT } from '../i18n/translations';

interface TransactionsViewProps {
  onOpenNewTransaction: (type: TransactionType) => void;
  onEditTransaction: (trn: Transaction) => void;
  initialAccountFilter?: string;
  initialCategoryFilter?: string;
  initialTypeFilter?: 'ALL' | TransactionType;
  initialTagFilter?: string;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  onOpenNewTransaction,
  onEditTransaction,
  initialAccountFilter = '',
  initialCategoryFilter = '',
  initialTypeFilter = 'ALL',
  initialTagFilter = '',
}) => {
  const { data, period, periodTransactions, bulkDeleteTransactions, bulkCategorizeTransactions, notify } = useWallet();
  const { lang } = useT();
  const isDe = lang === 'de';

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | TransactionType>(initialTypeFilter);
  const [accountFilter, setAccountFilter] = useState(initialAccountFilter);
  const [categoryFilter, setCategoryFilter] = useState(initialCategoryFilter);
  const [tagFilter, setTagFilter] = useState(initialTagFilter);
  const [importOpen, setImportOpen] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkCategoryId, setBulkCategoryId] = useState('');

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const t of data.transactions) {
      for (const tg of t.tags ?? []) set.add(tg);
    }
    return Array.from(set).sort();
  }, [data.transactions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const accMap = new Map(data.accounts.map((a) => [a.id, a]));
    const catMap = new Map(data.categories.map((c) => [c.id, c]));
    return periodTransactions.filter((t) => {
      if (typeFilter !== 'ALL' && t.type !== typeFilter) return false;
      if (accountFilter && t.accountId !== accountFilter && t.toAccountId !== accountFilter) return false;
      if (categoryFilter === 'UNCATEGORIZED' && (t.categoryId || (t.splits && t.splits.length > 0))) return false;
      if (categoryFilter && categoryFilter !== 'UNCATEGORIZED') {
        const inSplits = t.splits?.some((s) => s.categoryId === categoryFilter);
        if (t.categoryId !== categoryFilter && !inSplits) return false;
      }
      if (tagFilter && !(t.tags ?? []).includes(tagFilter)) return false;
      if (q) {
        const accName = accMap.get(t.accountId)?.name.toLowerCase() ?? '';
        const catName = t.categoryId ? catMap.get(t.categoryId)?.name.toLowerCase() ?? '' : '';
        const tagText = (t.tags ?? []).map((tg) => `#${tg}`).join(' ');
        const hay = `${t.title ?? ''} ${t.description ?? ''} ${accName} ${catName} ${tagText} ${t.amount}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [periodTransactions, query, typeFilter, accountFilter, categoryFilter, tagFilter, data.accounts, data.categories]);

  const stats = useMemo(
    () => computePeriodStats(filtered, data.accounts, data.settings.currency, data.exchangeRates),
    [filtered, data.accounts, data.settings.currency, data.exchangeRates]
  );

  const hasActiveFilters = query || typeFilter !== 'ALL' || accountFilter || categoryFilter || tagFilter;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds(new Set(filtered.map((t) => t.id)));
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  };

  const handleExportCsv = () => {
    const csv = exportTransactionsToCsv(filtered, data.accounts, data.categories);
    downloadFile(csv, `ivy-libre-transactions-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
    notify(
      isDe ? `${filtered.length} Buchungen als CSV exportiert` : `Exported ${filtered.length} transactions to CSV`,
      'success'
    );
  };

  const handlePrintPdf = () => {
    generatePrintableFinancialReport(
      filtered,
      data.accounts,
      data.categories,
      data.settings.currency,
      `${formatPeriodLabel(period, lang)} (${filtered.length})`,
      {
        exchangeRates: data.exchangeRates,
        hideBalance: data.settings.hideBalance,
        showDecimals: data.features.showDecimalNumber,
        lang,
      }
    );
  };

  const handleExportTaxZip = async () => {
    if (filtered.length === 0) {
      notify(isDe ? 'Keine Buchungen zum Exportieren vorhanden' : 'No transactions to export', 'info');
      return;
    }
    setExportingZip(true);
    try {
      const res = await exportDachTaxPackageZip({
        transactions: filtered,
        accounts: data.accounts,
        categories: data.categories,
        baseCurrency: data.settings.currency,
        periodName: formatPeriodLabel(period, lang),
        exchangeRates: data.exchangeRates,
        lang,
        onlyTaxTags: false,
      });
      notify(
        isDe
          ? `Steuerpaket (.zip) erstellt: ${res.exportedCount} Buchungen, ${res.receiptCount} Belege`
          : `Tax package (.zip) created: ${res.exportedCount} entries, ${res.receiptCount} receipts`,
        'success'
      );
    } catch {
      notify(isDe ? 'ZIP-Export fehlgeschlagen' : 'ZIP export failed', 'error');
    } finally {
      setExportingZip(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">
            {isDe ? 'Buchungen' : 'Transactions'}
          </h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            {filtered.length} {isDe ? 'Einträge · Ein' : 'entries · In'}{' '}
            <span className="font-mono tabular-nums text-[#12B880] font-semibold">
              {formatMoney(stats.income, data.settings.currency, {
                showDecimals: data.features.showDecimalNumber,
                hideBalance: data.settings.hideBalance,
              })}
            </span>
            {isDe ? ' · Aus ' : ' · Out '}
            <span className="font-mono tabular-nums text-[#09090A] dark:text-[#FAFAFC] font-semibold">
              {formatMoney(stats.expense, data.settings.currency, {
                showDecimals: data.features.showDecimalNumber,
                hideBalance: data.settings.hideBalance,
              })}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PeriodSelector />
          <button
            type="button"
            onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              selectMode
                ? 'border-[#5C3DF5] bg-[#5C3DF5]/10 text-[#5C3DF5]'
                : 'border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F]'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            {selectMode ? (isDe ? 'Fertig' : 'Done') : isDe ? 'Mehrfachauswahl' : 'Bulk Edit'}
          </button>
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F] transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            {isDe ? 'Bank-CSV' : 'Import CSV'}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F] transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F] transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            disabled={exportingZip}
            onClick={handleExportTaxZip}
            title={isDe ? 'Bericht + CSV + alle Belege als ZIP' : 'Report + CSV + all receipts as ZIP'}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#12B880]/40 bg-[#12B880]/10 text-[#12B880] hover:bg-[#12B880]/20 transition-colors disabled:opacity-50"
          >
            <FileArchive className="w-3.5 h-3.5" />
            {exportingZip ? 'ZIP…' : isDe ? 'Steuerpaket (.zip)' : 'Tax Pack (.zip)'}
          </button>
          <button
            type="button"
            onClick={() => onOpenNewTransaction('EXPENSE')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {isDe ? 'Neu' : 'New Entry'}
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-[#74747A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isDe ? 'Titel, Notiz, Konto, Kategorie, #Tag suchen...' : 'Search title, note, account, category...'}
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
            >
              <option value="">{isDe ? 'Alle Konten' : 'All accounts'}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
            >
              <option value="">{isDe ? 'Alle Kategorien' : 'All categories'}</option>
              <option value="UNCATEGORIZED">{isDe ? 'Ohne Kategorie' : 'Uncategorized'}</option>
              {data.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-1">
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              className="w-full px-2 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
            >
              <option value="">#Tag</option>
              {availableTags.map((tg) => (
                <option key={tg} value={tg}>
                  #{tg}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-1 flex items-center justify-end">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setTypeFilter('ALL');
                  setAccountFilter('');
                  setCategoryFilter('');
                  setTagFilter('');
                }}
                title={isDe ? 'Filter zurücksetzen' : 'Clear filters'}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#232327]"
              >
                <X className="w-3.5 h-3.5" />
                {isDe ? 'Reset' : 'Reset'}
              </button>
            )}
          </div>
        </div>

        <div className="inline-flex items-center rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F] p-0.5 text-xs font-semibold">
          {([
            ['ALL', isDe ? 'Alle' : 'All'],
            ['EXPENSE', isDe ? 'Ausgaben' : 'Expenses'],
            ['INCOME', isDe ? 'Einnahmen' : 'Income'],
            ['TRANSFER', isDe ? 'Umbuchungen' : 'Transfers'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTypeFilter(key)}
              className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                typeFilter === key
                  ? 'bg-white dark:bg-[#2E2E33] text-[#09090A] dark:text-[#FAFAFC] shadow-xs'
                  : 'text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectMode && (
        <div className="surface-card rounded-xl border border-[#5C3DF5]/40 bg-[#5C3DF5]/6 p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs">
            <span className="font-bold text-[#5C3DF5]">
              {selectedIds.size} {isDe ? 'ausgewählt' : 'selected'}
            </span>
            <button
              type="button"
              onClick={selectAllFiltered}
              className="font-semibold text-[#09090A] dark:text-[#FAFAFC] hover:underline"
            >
              {isDe ? `Alle auswählen (${filtered.length})` : `Select all (${filtered.length})`}
            </button>
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-[#74747A] hover:underline"
              >
                {isDe ? 'Aufheben' : 'Clear'}
              </button>
            )}
          </div>

          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={bulkCategoryId}
                onChange={(e) => setBulkCategoryId(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] text-xs"
              >
                <option value="">{isDe ? 'Ohne Kategorie' : 'Set Uncategorized'}</option>
                {data.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  bulkCategorizeTransactions(Array.from(selectedIds), bulkCategoryId || undefined);
                  exitSelectMode();
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC]"
              >
                {isDe ? 'Kategorie zuweisen' : 'Apply Category'}
              </button>
              <button
                type="button"
                onClick={() => {
                  bulkDeleteTransactions(Array.from(selectedIds));
                  exitSelectMode();
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#F53D3D] text-white hover:bg-[#CC3333]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {isDe ? `Löschen (${selectedIds.size})` : `Delete (${selectedIds.size})`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Ledger */}
      <div className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5">
        <TransactionList
          transactions={filtered}
          onSelect={onEditTransaction}
          selectable={selectMode}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
          showQuickRuleButton
          emptyTitle={isDe ? 'Keine passenden Buchungen' : 'No matching transactions'}
          emptySubtitle={
            hasActiveFilters
              ? isDe
                ? 'Versuche deine Suche oder Filter zurückzusetzen.'
                : 'Try clearing your search or filters.'
              : isDe
              ? 'Erfasse deine erste Einnahme, Ausgabe oder Umbuchung.'
              : 'Record your first income, expense, or transfer.'
          }
        />
      </div>

      <BankCsvImportModal open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
};
