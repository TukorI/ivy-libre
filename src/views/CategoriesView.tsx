import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Search, Play } from 'lucide-react';
import { ICON_CHOICES, IVY_PALETTE, type Category, type CategoryRule } from '../types';
import { useWallet } from '../store/useWalletStore';
import { convertAmount, getTransactionCategoryParts } from '../utils/math';
import { formatMoney } from '../utils/format';
import { Modal } from '../components/Modal';
import { IvyIcon } from '../components/IvyIcon';
import { PeriodSelector } from '../components/PeriodSelector';

export const CategoriesView: React.FC = () => {
  const {
    data,
    periodTransactions,
    upsertCategory,
    deleteCategory,
    upsertCategoryRule,
    deleteCategoryRule,
    applyRulesToUncategorized,
  } = useWallet();

  const [tab, setTab] = useState<'categories' | 'rules'>('categories');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState(IVY_PALETTE[1].hex);
  const [icon, setIcon] = useState('shopping-bag');

  // Rule modal state
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<CategoryRule | null>(null);
  const [rulePattern, setRulePattern] = useState('');
  const [ruleMatchMode, setRuleMatchMode] = useState<'contains' | 'exact' | 'regex'>('contains');
  const [ruleCategoryId, setRuleCategoryId] = useState(data.categories[0]?.id ?? '');
  const [ruleTxType, setRuleTxType] = useState<'ALL' | 'EXPENSE' | 'INCOME'>('EXPENSE');

  useEffect(() => {
    if (!ruleCategoryId && data.categories.length > 0) {
      setRuleCategoryId(data.categories[0].id);
    } else if (ruleCategoryId && !data.categories.some((c) => c.id === ruleCategoryId)) {
      setRuleCategoryId(data.categories[0]?.id ?? '');
    }
  }, [data.categories, ruleCategoryId]);

  const categoryTotals = useMemo(() => {
    const accMap = new Map(data.accounts.map((a) => [a.id, a]));
    const map = new Map<string, { income: number; expense: number; count: number }>();
    for (const t of periodTransactions) {
      if (t.type === 'TRANSFER') continue;
      const acc = accMap.get(t.accountId);
      const curCode = acc?.currency ?? data.settings.currency;
      for (const part of getTransactionCategoryParts(t)) {
        if (!part.categoryId) continue;
        const val = convertAmount(part.amount, curCode, data.settings.currency, data.exchangeRates);
        const curr = map.get(part.categoryId) ?? { income: 0, expense: 0, count: 0 };
        if (t.type === 'INCOME') curr.income += val;
        else curr.expense += val;
        curr.count += 1;
        map.set(part.categoryId, curr);
      }
    }
    return map;
  }, [periodTransactions, data.accounts, data.settings.currency, data.exchangeRates]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = data.categories.filter((c) => !q || c.name.toLowerCase().includes(q));
    return [...filtered].sort((a, b) =>
      data.features.sortCategoriesAscending ? a.name.localeCompare(b.name) : a.orderNum - b.orderNum
    );
  }, [data.categories, data.features.sortCategoriesAscending, search]);

  const uncategorizedCount = useMemo(
    () =>
      data.transactions.filter(
        (t) => !t.categoryId && (!t.splits || t.splits.length === 0) && t.type !== 'TRANSFER'
      ).length,
    [data.transactions]
  );

  const openCreate = () => {
    setEditing(null);
    setName('');
    setColor(IVY_PALETTE[Math.floor(Math.random() * IVY_PALETTE.length)].hex);
    setIcon('shopping-bag');
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setColor(cat.color);
    setIcon(cat.icon);
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    upsertCategory({
      id: editing?.id,
      name: name.trim(),
      color,
      icon,
      orderNum: editing?.orderNum,
    });
    setModalOpen(false);
  };

  const openCreateRule = () => {
    setEditingRule(null);
    setRulePattern('');
    setRuleMatchMode('contains');
    setRuleCategoryId(data.categories[0]?.id ?? '');
    setRuleTxType('EXPENSE');
    setRuleModalOpen(true);
  };

  const openEditRule = (rule: CategoryRule) => {
    setEditingRule(rule);
    setRulePattern(rule.pattern);
    setRuleMatchMode(rule.matchMode);
    setRuleCategoryId(rule.categoryId);
    setRuleTxType(rule.transactionType);
    setRuleModalOpen(true);
  };

  const handleSaveRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rulePattern.trim() || !ruleCategoryId) return;
    upsertCategoryRule({
      id: editingRule?.id,
      pattern: rulePattern.trim(),
      matchMode: ruleMatchMode,
      categoryId: ruleCategoryId,
      transactionType: ruleTxType,
      enabled: editingRule ? editingRule.enabled : true,
    });
    setRuleModalOpen(false);
  };

  const compact = data.features.compactCategoriesMode;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">Categories & Auto-Rules</h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            {data.categories.length} categories · {data.categoryRules.length} auto-categorization rules
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F] p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab('categories')}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                tab === 'categories' ? 'bg-white dark:bg-[#2E2E33] text-[#09090A] dark:text-[#FAFAFC] shadow-xs' : 'text-[#74747A]'
              }`}
            >
              Categories
            </button>
            <button
              type="button"
              onClick={() => setTab('rules')}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                tab === 'rules' ? 'bg-white dark:bg-[#2E2E33] text-[#09090A] dark:text-[#FAFAFC] shadow-xs' : 'text-[#74747A]'
              }`}
            >
              Auto-Rules ({data.categoryRules.length})
            </button>
          </div>
          {tab === 'categories' ? (
            <>
              <PeriodSelector compact />
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add Category
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={applyRulesToUncategorized}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F] whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 text-[#12B880]" />
                Apply to Uncategorized ({uncategorizedCount})
              </button>
              <button
                type="button"
                onClick={openCreateRule}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add Rule
              </button>
            </>
          )}
        </div>
      </div>

      {tab === 'categories' ? (
        <>
          {data.features.showCategorySearchBar && (
            <div className="relative max-w-sm">
              <Search className="w-4 h-4 text-[#74747A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search categories..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
              />
            </div>
          )}

          <div className={compact ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'}>
            {list.map((c) => {
              const stats = categoryTotals.get(c.id) ?? { income: 0, expense: 0, count: 0 };
              return (
                <div
                  key={c.id}
                  className={`surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] ${compact ? 'p-3.5' : 'p-4'} flex items-center justify-between gap-3`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`${compact ? 'w-8 h-8' : 'w-10 h-10'} rounded-xl flex items-center justify-center text-white shrink-0`}
                      style={{ backgroundColor: c.color }}
                    >
                      <IvyIcon name={c.icon} className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC] truncate">{c.name}</p>
                      <p className="text-xs text-[#74747A] font-mono tabular-nums truncate">
                        {stats.expense > 0
                          ? `-${formatMoney(stats.expense, data.settings.currency, { showDecimals: data.features.showDecimalNumber, hideBalance: data.settings.hideBalance })}`
                          : stats.income > 0
                          ? `+${formatMoney(stats.income, data.settings.currency, { showDecimals: data.features.showDecimalNumber, hideBalance: data.settings.hideBalance })}`
                          : 'No activity'}
                        {stats.count > 0 ? ` · ${stats.count}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEdit(c)}
                    aria-label={`Edit ${c.name}`}
                    className="p-1.5 rounded-lg text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#232327]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] divide-y divide-[#EBEBF0] dark:divide-[#242428]">
          {data.categoryRules.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <p className="text-sm font-semibold text-[#09090A] dark:text-[#FAFAFC]">No auto-categorization rules yet</p>
              <p className="mt-1 text-xs text-[#74747A]">
                Rules automatically assign a category when typing a transaction or importing bank CSVs.
              </p>
            </div>
          ) : (
            data.categoryRules.map((rule) => {
              const cat = data.categories.find((c) => c.id === rule.categoryId);
              return (
                <div key={rule.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) => upsertCategoryRule({ ...rule, enabled: e.target.checked })}
                      className="mt-1 w-4 h-4 accent-[#5C3DF5] shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#09090A] dark:text-[#FAFAFC] break-words">
                        {rule.pattern}
                      </p>
                      <p className="text-xs text-[#74747A] mt-0.5">
                        Match: {rule.matchMode} · Type: {rule.transactionType} →{' '}
                        <span className="font-semibold text-[#09090A] dark:text-[#FAFAFC]">
                          {cat?.name ?? 'Unknown'}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditRule(rule)}
                      aria-label="Edit rule"
                      className="p-1.5 rounded-lg text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#232327]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCategoryRule(rule.id)}
                      aria-label="Delete rule"
                      className="p-1.5 rounded-lg text-[#74747A] hover:text-[#F53D3D]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Category Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Category' : 'Create Category'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">Category Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Groceries"
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">Color</label>
            <div className="flex flex-wrap gap-2">
              {IVY_PALETTE.map((p) => (
                <button
                  key={p.hex}
                  type="button"
                  onClick={() => setColor(p.hex)}
                  aria-label={p.name}
                  className={`w-7 h-7 rounded-lg transition-transform ${color === p.hex ? 'ring-2 ring-offset-2 ring-[#5C3DF5] dark:ring-offset-[#141416] scale-105' : ''}`}
                  style={{ backgroundColor: p.hex }}
                />
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">Icon</label>
            <div className="grid grid-cols-7 gap-1.5">
              {ICON_CHOICES.map((ic) => (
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

          <div className="flex items-center justify-between pt-3 border-t border-[#EBEBF0] dark:border-[#2A2A2E]">
            {editing ? (
              <button
                type="button"
                onClick={() => {
                  deleteCategory(editing.id);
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
                {editing ? 'Save Category' : 'Create Category'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Auto-Rule Modal */}
      <Modal open={ruleModalOpen} onClose={() => setRuleModalOpen(false)} title={editingRule ? 'Edit Auto-Rule' : 'New Auto-Rule'}>
        <form onSubmit={handleSaveRule} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              Keywords (comma-separated) or Regex
            </label>
            <input
              type="text"
              required
              value={rulePattern}
              onChange={(e) => setRulePattern(e.target.value)}
              placeholder="e.g. rewe, edeka, lidl, trader joe"
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">Match Mode</label>
              <select
                value={ruleMatchMode}
                onChange={(e) => setRuleMatchMode(e.target.value as 'contains' | 'exact' | 'regex')}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
              >
                <option value="contains">Contains</option>
                <option value="exact">Exact Title</option>
                <option value="regex">Regex</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">Type</label>
              <select
                value={ruleTxType}
                onChange={(e) => setRuleTxType(e.target.value as 'ALL' | 'EXPENSE' | 'INCOME')}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
              >
                <option value="EXPENSE">Expenses</option>
                <option value="INCOME">Income</option>
                <option value="ALL">All</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">Target Category</label>
              <select
                value={ruleCategoryId}
                onChange={(e) => setRuleCategoryId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
              >
                {data.categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#EBEBF0] dark:border-[#2A2A2E]">
            <button type="button" onClick={() => setRuleModalOpen(false)} className="px-4 py-2 rounded-lg text-xs font-semibold text-[#74747A]">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC]">
              {editingRule ? 'Save Rule' : 'Create Rule'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
