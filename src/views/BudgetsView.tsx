import React, { useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import type { Budget } from '../types';
import { useWallet } from '../store/useWalletStore';
import { computeBudgetSpent, determineBudgetType } from '../utils/math';
import { formatMoney } from '../utils/format';
import { Modal } from '../components/Modal';
import { PeriodSelector } from '../components/PeriodSelector';

export const BudgetsView: React.FC = () => {
  const { data, periodTransactions, upsertBudget, deleteBudget } = useWallet();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [accountIds, setAccountIds] = useState<string[]>([]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setAmount('');
    setCategoryIds([]);
    setAccountIds([]);
    setModalOpen(true);
  };

  const openEdit = (b: Budget) => {
    setEditing(b);
    setName(b.name);
    setAmount(String(b.amount));
    setCategoryIds(b.categoryIds);
    setAccountIds(b.accountIds);
    setModalOpen(true);
  };

  const toggleId = (list: string[], id: string, setter: (v: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(amount);
    if (!name.trim() || !Number.isFinite(num) || num <= 0) return;
    upsertBudget({
      id: editing?.id,
      name: name.trim(),
      amount: num,
      categoryIds,
      accountIds,
      orderId: editing?.orderId,
    });
    setModalOpen(false);
  };

  const fmt = (val: number) =>
    formatMoney(val, data.settings.currency, {
      showDecimals: data.features.showDecimalNumber,
      hideBalance: data.settings.hideBalance,
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">Budgets</h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            Track spending limits across all categories or focused groups.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PeriodSelector compact />
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Budget
          </button>
        </div>
      </div>

      {data.budgets.length === 0 ? (
        <div className="py-16 px-4 text-center rounded-xl border border-dashed border-[#CBCBD6] dark:border-[#303033]">
          <p className="text-sm font-semibold text-[#09090A] dark:text-[#FAFAFC]">No budgets configured</p>
          <p className="mt-1 text-xs text-[#74747A]">Create a total or category spending cap to monitor progress.</p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC]"
          >
            <Plus className="w-4 h-4" />
            Create First Budget
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.budgets.map((b) => {
            const spent = computeBudgetSpent(b, periodTransactions, data.accounts, data.settings.currency, data.exchangeRates);
            const pct = b.amount > 0 ? (spent / b.amount) * 100 : 0;
            const exceeded = spent > b.amount;
            const remaining = b.amount - spent;
            const barColor = exceeded ? '#F53D3D' : pct >= 80 ? '#F57A3D' : '#12B880';

            const catNames = b.categoryIds
              .map((id) => data.categories.find((c) => c.id === id)?.name)
              .filter(Boolean)
              .join(', ');

            return (
              <div
                key={b.id}
                className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC] truncate">{b.name}</h2>
                    <p className="text-xs text-[#74747A] mt-0.5 truncate">
                      {determineBudgetType(b.categoryIds.length)}
                      {catNames ? ` · ${catNames}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEdit(b)}
                    aria-label={`Edit ${b.name}`}
                    className="p-1.5 rounded-lg text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#232327]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="mt-4 flex items-baseline justify-between gap-2">
                  <div>
                    <span className="text-xl font-extrabold font-mono tabular-nums text-[#09090A] dark:text-[#FAFAFC]">
                      {fmt(spent)}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-[#74747A] ml-1.5">
                      of {fmt(b.amount)}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-semibold font-mono tabular-nums ${
                      exceeded ? 'text-[#F53D3D]' : pct >= 80 ? 'text-[#F57A3D]' : 'text-[#12B880]'
                    }`}
                  >
                    {exceeded ? `${fmt(Math.abs(remaining))} over` : `${fmt(remaining)} left`}
                  </span>
                </div>

                <div className="mt-3 h-2 w-full rounded-full bg-[#EBEBF0] dark:bg-[#242428] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, pct)}%`, backgroundColor: barColor }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] font-mono tabular-nums text-[#74747A]">
                  {pct.toFixed(0)}% used
                </p>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Budget' : 'Create Budget'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">Budget Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Monthly Groceries"
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                Limit ({data.settings.currency})
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="500.00"
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              Categories (leave none selected for Total Budget)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {data.categories.map((c) => {
                const selected = categoryIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleId(categoryIds, c.id, setCategoryIds)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                      selected
                        ? 'text-white border-transparent'
                        : 'border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]'
                    }`}
                    style={selected ? { backgroundColor: c.color } : undefined}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              Accounts (leave none selected for all accounts)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {data.accounts.map((a) => {
                const selected = accountIds.includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => toggleId(accountIds, a.id, setAccountIds)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                      selected
                        ? 'bg-[#5C3DF5] text-white border-transparent'
                        : 'border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]'
                    }`}
                  >
                    {a.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-[#EBEBF0] dark:border-[#2A2A2E]">
            {editing ? (
              <button
                type="button"
                onClick={() => {
                  deleteBudget(editing.id);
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
                {editing ? 'Save Budget' : 'Create Budget'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
};
