import React, { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { COMMON_CURRENCIES, ICON_CHOICES, IVY_PALETTE, type Account } from '../types';
import { useWallet } from '../store/useWalletStore';
import { computeAccountBalance, computePeriodStats, computeWalletBalance, convertAmount } from '../utils/math';
import { formatMoney } from '../utils/format';
import { Modal } from '../components/Modal';
import { IvyIcon } from '../components/IvyIcon';
import { PeriodSelector } from '../components/PeriodSelector';

export const AccountsView: React.FC<{ onFilterTransactionsByAccount?: (accountId: string) => void }> = ({
  onFilterTransactionsByAccount,
}) => {
  const { data, periodTransactions, upsertAccount, deleteAccount } = useWallet();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(data.settings.currency);
  const [color, setColor] = useState(IVY_PALETTE[0].hex);
  const [icon, setIcon] = useState('landmark');
  const [includeInBalance, setIncludeInBalance] = useState(true);
  const [initialBalance, setInitialBalance] = useState('');

  const { upsertTransaction } = useWallet();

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
      const newId = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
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
          title: 'Initial Balance',
          dateTime: new Date().toISOString(),
        });
      }
    }
    setModalOpen(false);
  };

  const compact = data.features.compactAccountsMode;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">Accounts</h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            {data.accounts.length} wallets
            {!data.features.hideTotalBalance && (
              <>
                {' · Total '}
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
                {' · Excluded '}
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
            Add Account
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
                      {!acc.includeInBalance ? ' · Excluded from total' : ''}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(acc)}
                  aria-label={`Edit ${acc.name}`}
                  className="p-1.5 rounded-lg text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#232327] transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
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
                    <p className="text-[#74747A]">Period Income</p>
                    <p className="font-mono tabular-nums font-semibold text-[#12B880] mt-0.5">
                      +{formatMoney(accStats.income, acc.currency, {
                        showDecimals: data.features.showDecimalNumber,
                        hideBalance: data.settings.hideBalance,
                      })}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#74747A]">Period Expenses</p>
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Account' : 'Create Account'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">Account Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Main Checking"
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">Currency</label>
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
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">Starting Balance (optional)</label>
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
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">Color</label>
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
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">Icon</label>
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
            <span className="text-[#09090A] dark:text-[#FAFAFC]">Include in total balance</span>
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
                Delete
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
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC]"
              >
                {editing ? 'Save Account' : 'Create Account'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
};
