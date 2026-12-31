import React, { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Scale } from 'lucide-react';
import { COMMON_CURRENCIES, ICON_CHOICES, IVY_PALETTE, type Account } from '../types';
import { useWallet } from '../store/useWalletStore';
import { computeAccountBalance, computeBalanceAdjustment, computePeriodStats, computeWalletBalance, convertAmount, generateId } from '../utils/math';
import { formatMoney } from '../utils/format';
import { Modal } from '../components/Modal';
import { IvyIcon } from '../components/IvyIcon';
import { PeriodSelector } from '../components/PeriodSelector';
import { useT } from '../i18n/translations';

export const AccountsView: React.FC<{ onFilterTransactionsByAccount?: (accountId: string) => void }> = ({
  onFilterTransactionsByAccount,
}) => {
  const { data, periodTransactions, upsertAccount, deleteAccount, upsertTransaction, notify } = useWallet();
  const { lang } = useT();
  const isDe = lang === 'de';

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(data.settings.currency);
  const [color, setColor] = useState(IVY_PALETTE[0].hex);
  const [icon, setIcon] = useState('landmark');
  const [includeInBalance, setIncludeInBalance] = useState(true);
  const [initialBalance, setInitialBalance] = useState('');

  // Balance reconciliation modal state
  const [reconcileAcc, setReconcileAcc] = useState<Account | null>(null);
  const [targetBalanceInput, setTargetBalanceInput] = useState('');
  const [reconcileNote, setReconcileNote] = useState('');

  const totalBalance = useMemo(
    () => computeWalletBalance(data.accounts, data.transactions, data.settings.currency, data.exchangeRates),
    [data.accounts, data.transactions, data.settings.currency, data.exchangeRates]
  );

  const totalExcluded = useMemo(
    () =>
      computeWalletBalance(data.accounts, data.transactions, data.settings.currency, data.exchangeRates, true) -
      totalBalance,
    [data.accounts, data.transactions, data.settings.currency, data.exchangeRates, totalBalance]
  );

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCurrency(data.settings.currency);
    setColor(IVY_PALETTE[0].hex);
    setIcon('landmark');
    setIncludeInBalance(true);
    setInitialBalance('');
    setModalOpen(true);
  };

  const openEdit = (acc: Account) => {
    setEditing(acc);
    setName(acc.name);
    setCurrency(acc.currency);
    setColor(acc.color);
    setIcon(acc.icon);
    setIncludeInBalance(acc.includeInBalance);
    setInitialBalance('');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (editing) {
      upsertAccount({
        id: editing.id,
        name: name.trim(),
        currency: currency.toUpperCase(),
        color,
        icon,
        includeInBalance,
        orderNum: editing.orderNum,
      });
    } else {
      const newId = generateId();
      upsertAccount({
        id: newId,
        name: name.trim(),
        currency: currency.toUpperCase(),
        color,
        icon,
        includeInBalance,
      });
      const bal = parseFloat(initialBalance);
      if (Number.isFinite(bal) && bal !== 0) {
        upsertTransaction({
          type: bal > 0 ? 'INCOME' : 'EXPENSE',
          accountId: newId,
          amount: Math.abs(bal),
          title: isDe ? 'Anfangssaldo' : 'Initial Balance',
          dateTime: new Date().toISOString(),
        });
      }
    }
    setModalOpen(false);
  };

  const openReconcile = (acc: Account) => {
    const currentBal = computeAccountBalance(acc.id, data.transactions);
    setReconcileAcc(acc);
    setTargetBalanceInput(currentBal.toFixed(2));
    setReconcileNote('');
  };

  const reconcileCurrentBalance = reconcileAcc ? computeAccountBalance(reconcileAcc.id, data.transactions) : 0;
  const parsedTargetBalance = parseFloat(targetBalanceInput.replace(',', '.'));
  const reconcileAdjustment =
    reconcileAcc && Number.isFinite(parsedTargetBalance)
      ? computeBalanceAdjustment(reconcileCurrentBalance, parsedTargetBalance)
      : { diff: 0, type: null, amount: 0 };

  const handleReconcileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcileAcc || !Number.isFinite(parsedTargetBalance)) {
      notify(isDe ? 'Bitte einen gültigen Zielkontostand eingeben' : 'Enter a valid target balance', 'error');
      return;
    }
    if (!reconcileAdjustment.type || reconcileAdjustment.amount <= 0) {
      notify(isDe ? 'Kontostand stimmt bereits exakt überein' : 'Balance already matches', 'info');
      setReconcileAcc(null);
      return;
    }
    upsertTransaction({
      type: reconcileAdjustment.type,
      accountId: reconcileAcc.id,
      amount: reconcileAdjustment.amount,
      title: isDe ? 'Kontostandabgleich' : 'Balance Reconciliation',
      description:
        reconcileNote.trim() ||
        (isDe
          ? `Saldenkorrektur (${formatMoney(reconcileCurrentBalance, reconcileAcc.currency)} → ${formatMoney(parsedTargetBalance, reconcileAcc.currency)})`
          : `Reconciled (${formatMoney(reconcileCurrentBalance, reconcileAcc.currency)} → ${formatMoney(parsedTargetBalance, reconcileAcc.currency)})`),
      dateTime: new Date().toISOString(),
    });
    notify(
      isDe
        ? `Saldenkorrektur für ${reconcileAcc.name} gebucht`
        : `Reconciliation entry saved for ${reconcileAcc.name}`,
      'success'
    );
    setReconcileAcc(null);
  };

  const compact = data.features.compactAccountsMode;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">
            {isDe ? 'Konten & Wallets' : 'Accounts'}
          </h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            {data.accounts.length} {isDe ? (data.accounts.length === 1 ? 'Konto' : 'Konten') : 'wallets'}
            {!data.features.hideTotalBalance && (
              <>
                {isDe ? ' · Gesamt ' : ' · Total '}
                <span className="font-mono tabular-nums font-semibold text-[#09090A] dark:text-[#FAFAFC]">
                  {formatMoney(totalBalance, data.settings.currency, {
                    showDecimals: data.features.showDecimalNumber,
                    hideBalance: data.settings.hideBalance,
                  })}
                </span>
              </>
            )}
            {Math.abs(totalExcluded) > 0.01 && (
              <>
                {isDe ? ' · Ausgeblendet ' : ' · Excluded '}
                {formatMoney(totalExcluded, data.settings.currency, {
                  showDecimals: data.features.showDecimalNumber,
                  hideBalance: data.settings.hideBalance,
                })}
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PeriodSelector compact />
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {isDe ? 'Konto hinzufügen' : 'Add Account'}
          </button>
        </div>
      </div>

      <div className={compact ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3' : 'grid grid-cols-1 md:grid-cols-2 gap-4'}>
        {data.accounts.map((acc) => {
          const bal = computeAccountBalance(acc.id, data.transactions);
          const converted = convertAmount(bal, acc.currency, data.settings.currency, data.exchangeRates);
          const accStats = computePeriodStats(periodTransactions, data.accounts, acc.currency, data.exchangeRates, acc.id);
          return (
            <div
              key={acc.id}
              className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onFilterTransactionsByAccount?.(acc.id)}
                  className="flex items-center gap-3 min-w-0 text-left group"
                >
                  <div
                    className={`${compact ? 'w-9 h-9' : 'w-11 h-11'} rounded-xl flex items-center justify-center text-white shrink-0`}
                    style={{ backgroundColor: acc.color }}
                  >
                    <IvyIcon name={acc.icon} className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC] truncate group-hover:text-[#5C3DF5] transition-colors">
                      {acc.name}
                    </h2>
                    <p className="text-xs text-[#74747A]">
                      {acc.currency}
                      {!acc.includeInBalance
                        ? isDe
                          ? ' · Nicht im Gesamtsaldo'
                          : ' · Excluded from total'
                        : ''}
                    </p>
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openReconcile(acc)}
                    title={isDe ? 'Kontostand mit Bank abgleichen' : 'Reconcile account balance'}
                    aria-label={`${isDe ? 'Abgleichen' : 'Reconcile'} ${acc.name}`}
                    className="p-1.5 rounded-lg text-[#74747A] hover:text-[#5C3DF5] hover:bg-[#5C3DF5]/10 transition-colors"
                  >
                    <Scale className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(acc)}
                    aria-label={`${isDe ? 'Bearbeiten' : 'Edit'} ${acc.name}`}
                    className="p-1.5 rounded-lg text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#232327] transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="mt-4">
                <p className={`${compact ? 'text-xl' : 'text-2xl'} font-extrabold font-mono tabular-nums text-[#09090A] dark:text-[#FAFAFC]`}>
                  {formatMoney(bal, acc.currency, {
                    showDecimals: data.features.showDecimalNumber,
                    hideBalance: data.settings.hideBalance,
                  })}
                </p>
                {acc.currency !== data.settings.currency && (
                  <p className="text-xs font-mono tabular-nums text-[#74747A] mt-0.5">
                    ≈ {formatMoney(converted, data.settings.currency, {
                      showDecimals: data.features.showDecimalNumber,
                      hideBalance: data.settings.hideBalance,
                    })}
                  </p>
                )}
              </div>

              {!compact && (
                <div className="mt-4 pt-3 border-t border-[#EBEBF0] dark:border-[#242428] grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-[#74747A]">{isDe ? 'Einnahmen (Zeitraum)' : 'Period Income'}</p>
                    <p className="font-mono tabular-nums font-semibold text-[#12B880] mt-0.5">
                      +{formatMoney(accStats.income, acc.currency, {
                        showDecimals: data.features.showDecimalNumber,
                        hideBalance: data.settings.hideBalance,
                      })}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#74747A]">{isDe ? 'Ausgaben (Zeitraum)' : 'Period Expenses'}</p>
                    <p className="font-mono tabular-nums font-semibold text-[#09090A] dark:text-[#FAFAFC] mt-0.5">
                      -{formatMoney(accStats.expense, acc.currency, {
                        showDecimals: data.features.showDecimalNumber,
                        hideBalance: data.settings.hideBalance,
                      })}
                    </p>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? (isDe ? 'Konto bearbeiten' : 'Edit Account') : isDe ? 'Konto erstellen' : 'Create Account'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe ? 'Kontoname' : 'Account Name'}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isDe ? 'z.B. Girokonto' : 'e.g. Main Checking'}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe ? 'Währung' : 'Currency'}
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
              >
                {COMMON_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!editing && (
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe ? 'Startguthaben (optional)' : 'Starting Balance (optional)'}
              </label>
              <input
                type="number"
                step="0.01"
                value={initialBalance}
                onChange={(e) => setInitialBalance(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              {isDe ? 'Farbe' : 'Color'}
            </label>
            <div className="flex flex-wrap gap-2">
              {IVY_PALETTE.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setColor(c.hex)}
                  aria-label={c.name}
                  className={`w-7 h-7 rounded-lg transition-transform ${color === c.hex ? 'ring-2 ring-offset-2 ring-[#5C3DF5] dark:ring-offset-[#141416] scale-105' : ''}`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              {isDe ? 'Symbol' : 'Icon'}
            </label>
            <div className="grid grid-cols-7 gap-1.5">
              {ICON_CHOICES.slice(0, 14).map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setIcon(ic)}
                  className={`h-9 rounded-lg flex items-center justify-center border transition-colors ${
                    icon === ic
                      ? 'border-[#5C3DF5] bg-[#5C3DF5]/12 text-[#5C3DF5]'
                      : 'border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]'
                  }`}
                >
                  <IvyIcon name={ic} className="w-4 h-4" />
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={includeInBalance}
              onChange={(e) => setIncludeInBalance(e.target.checked)}
              className="rounded accent-[#5C3DF5] w-4 h-4"
            />
            <span className="text-[#09090A] dark:text-[#FAFAFC]">
              {isDe ? 'In Gesamtsaldo einbeziehen' : 'Include in total balance'}
            </span>
          </label>

          <div className="flex items-center justify-between pt-3 border-t border-[#EBEBF0] dark:border-[#2A2A2E]">
            {editing && data.accounts.length > 1 ? (
              <button
                type="button"
                onClick={() => {
                  deleteAccount(editing.id);
                  setModalOpen(false);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#F53D3D] hover:bg-[#F53D3D]/10"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {isDe ? 'Löschen' : 'Delete'}
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-[#74747A] hover:bg-[#EBEBF0]/70 dark:hover:bg-[#232327]"
              >
                {isDe ? 'Abbrechen' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC]"
              >
                {editing ? (isDe ? 'Konto speichern' : 'Save Account') : isDe ? 'Konto erstellen' : 'Create Account'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
      <Modal
        open={Boolean(reconcileAcc)}
        onClose={() => setReconcileAcc(null)}
        title={
          reconcileAcc
            ? isDe
              ? `Kontostand abgleichen — ${reconcileAcc.name}`
              : `Reconcile Balance — ${reconcileAcc.name}`
            : ''
        }
        maxWidth="max-w-md"
      >
        {reconcileAcc && (
          <form onSubmit={handleReconcileSubmit} className="space-y-4">
            <div className="p-3 rounded-xl bg-[#FAFAFC] dark:bg-[#09090A] border border-[#EBEBF0] dark:border-[#242428] flex items-center justify-between text-xs">
              <span className="text-[#74747A]">
                {isDe ? 'Aktueller Saldo in Ivy Libre' : 'Current recorded balance'}
              </span>
              <span className="font-mono tabular-nums font-bold text-[#09090A] dark:text-[#FAFAFC]">
                {formatMoney(reconcileCurrentBalance, reconcileAcc.currency, {
                  showDecimals: data.features.showDecimalNumber,
                })}
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe
                  ? `Tatsächlicher Kontostand laut Bank (${reconcileAcc.currency})`
                  : `Actual bank balance (${reconcileAcc.currency})`}
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={targetBalanceInput}
                onChange={(e) => setTargetBalanceInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-base font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe ? 'Notiz (optional)' : 'Note (optional)'}
              </label>
              <input
                type="text"
                value={reconcileNote}
                onChange={(e) => setReconcileNote(e.target.value)}
                placeholder={isDe ? 'z.B. Bankauszug Ende Monat' : 'e.g. Month-end bank statement'}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-xs focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
              />
            </div>

            <div className="p-3 rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] text-xs flex items-center justify-between">
              <span className="text-[#74747A]">
                {reconcileAdjustment.type === 'INCOME'
                  ? isDe
                    ? 'Automatische Korrektur (Einnahme)'
                    : 'Auto-adjustment (Income)'
                  : reconcileAdjustment.type === 'EXPENSE'
                  ? isDe
                    ? 'Automatische Korrektur (Ausgabe)'
                    : 'Auto-adjustment (Expense)'
                  : isDe
                  ? 'Differenz'
                  : 'Difference'}
              </span>
              <span
                className={`font-mono tabular-nums font-extrabold ${
                  reconcileAdjustment.type === 'INCOME'
                    ? 'text-[#12B880]'
                    : reconcileAdjustment.type === 'EXPENSE'
                    ? 'text-[#F53D3D]'
                    : 'text-[#74747A]'
                }`}
              >
                {reconcileAdjustment.type
                  ? formatMoney(reconcileAdjustment.diff, reconcileAcc.currency, {
                      showDecimals: true,
                      showSign: true,
                    })
                  : isDe
                  ? 'Exakt 0,00'
                  : 'Exact 0.00'}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#EBEBF0] dark:border-[#2A2A2E]">
              <button
                type="button"
                onClick={() => setReconcileAcc(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-[#74747A] hover:bg-[#EBEBF0]/70 dark:hover:bg-[#232327]"
              >
                {isDe ? 'Abbrechen' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={!reconcileAdjustment.type}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] disabled:opacity-40"
              >
                {isDe ? 'Korrekturbuchung erstellen' : 'Book Adjustment'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
