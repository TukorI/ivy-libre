import React, { useMemo } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Paperclip, Split, Users, Sparkles } from 'lucide-react';
import type { Transaction } from '../types';
import { useWallet } from '../store/useWalletStore';
import { formatDateGroupHeader, formatMoney } from '../utils/format';
import { convertAmount } from '../utils/math';
import { IvyIcon } from './IvyIcon';

interface TransactionListProps {
  transactions: Transaction[];
  onSelect: (trn: Transaction) => void;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  emptyTitle?: string;
  emptySubtitle?: string;
  emptyAction?: React.ReactNode;
  showQuickRuleButton?: boolean;
}

export const TransactionList: React.FC<TransactionListProps> = ({
  transactions,
  onSelect,
  selectable = false,
  selectedIds,
  onToggleSelect,
  emptyTitle,
  emptySubtitle,
  emptyAction,
  showQuickRuleButton = false,
}) => {
  const { data, upsertCategoryRule, notify } = useWallet();
  const lang = data.settings.language === 'de' ? 'de' : 'en';
  const isDe = lang === 'de';
  const resolvedEmptyTitle = emptyTitle ?? (isDe ? 'Keine Buchungen gefunden' : 'No transactions found');
  const resolvedEmptySubtitle =
    emptySubtitle ??
    (isDe
      ? 'Füge deine erste Einnahme, Ausgabe oder Umbuchung hinzu.'
      : 'Add your first income, expense, or transfer to see it here.');
  const accMap = useMemo(() => new Map(data.accounts.map((a) => [a.id, a])), [data.accounts]);
  const catMap = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);

  const groups = useMemo(() => {
    const map = new Map<string, { iso: string; items: Transaction[]; dayNet: number }>();
    for (const t of transactions) {
      const d = new Date(t.dateTime);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (!map.has(key)) map.set(key, { iso: t.dateTime, items: [], dayNet: 0 });
      const g = map.get(key)!;
      g.items.push(t);
      // Multi-currency fix: convert each transaction into baseCurrency before summing dayNet
      const acc = accMap.get(t.accountId);
      const converted = convertAmount(t.amount, acc?.currency ?? data.settings.currency, data.settings.currency, data.exchangeRates);
      if (t.type === 'INCOME') g.dayNet += converted;
      else if (t.type === 'EXPENSE') g.dayNet -= converted;
    }
    return Array.from(map.entries()).map(([key, val]) => ({ key, ...val }));
  }, [transactions, accMap, data.settings.currency, data.exchangeRates]);

  const handleQuickRuleFromTx = (e: React.MouseEvent, t: Transaction) => {
    e.stopPropagation();
    if (!t.title || !t.categoryId || t.type === 'TRANSFER') return;
    const keyword = t.title.trim().split(/\s+/).slice(0, 2).join(' ').toLowerCase();
    if (!keyword) return;
    upsertCategoryRule({
      pattern: keyword,
      matchMode: 'contains',
      categoryId: t.categoryId,
      transactionType: t.type,
      enabled: true,
    });
    notify(
      lang === 'de' ? `Regel erstellt: "${keyword}"` : `Rule created: "${keyword}"`,
      'success'
    );
  };

  if (transactions.length === 0) {
    return (
      <div className="py-12 px-4 text-center rounded-xl border border-dashed border-[#CBCBD6] dark:border-[#303033]">
        <p className="text-sm font-semibold text-[#09090A] dark:text-[#FAFAFC]">{resolvedEmptyTitle}</p>
        <p className="mt-1 text-xs text-[#74747A]">{resolvedEmptySubtitle}</p>
        {emptyAction && <div className="mt-4">{emptyAction}</div>}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {groups.map((group) => {
        const header = formatDateGroupHeader(group.iso, lang);
        return (
          <div key={group.key}>
            <div className="flex items-baseline justify-between pb-2 mb-1 border-b border-[#EBEBF0] dark:border-[#242428]">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-bold text-[#09090A] dark:text-[#FAFAFC]">{header.label}</span>
                <span className="text-xs text-[#74747A]">{header.sub}</span>
              </div>
              <span
                className={`text-xs font-mono tabular-nums font-semibold ${
                  group.dayNet > 0 ? 'text-[#12B880]' : 'text-[#74747A]'
                }`}
              >
                {formatMoney(group.dayNet, data.settings.currency, {
                  showDecimals: data.features.showDecimalNumber,
                  hideBalance: data.settings.hideBalance,
                  showSign: true,
                })}
              </span>
            </div>

            <div className="divide-y divide-[#EBEBF0]/70 dark:divide-[#1F1F23]">
              {group.items.map((t) => {
                const acc = accMap.get(t.accountId);
                const toAcc = t.toAccountId ? accMap.get(t.toAccountId) : undefined;
                const hasSplits = Boolean(t.splits && t.splits.length > 0);
                const primaryCatId = hasSplits ? t.splits?.[0]?.categoryId : t.categoryId;
                const cat = primaryCatId ? catMap.get(primaryCatId) : undefined;
                const displayTitle =
                  t.title ||
                  (t.type === 'TRANSFER'
                    ? `${acc?.name ?? (isDe ? 'Konto' : 'Account')} → ${toAcc?.name ?? (isDe ? 'Konto' : 'Account')}`
                    : cat?.name || (t.type === 'INCOME' ? (isDe ? 'Einnahme' : 'Income') : isDe ? 'Ausgabe' : 'Expense'));

                const color =
                  t.type === 'TRANSFER' ? '#5C3DF5' : cat?.color ?? (t.type === 'INCOME' ? '#12B880' : '#F53D3D');
                const isSelected = Boolean(selectedIds?.has(t.id));

                return (
                  <div key={t.id} className="flex items-center gap-2 group">
                    {selectable && onToggleSelect && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(t.id)}
                        aria-label={`Select ${displayTitle}`}
                        className="w-4 h-4 accent-[#5C3DF5] shrink-0 cursor-pointer"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => (selectable && onToggleSelect ? onToggleSelect(t.id) : onSelect(t))}
                      className={`flex-1 min-w-0 flex items-center justify-between gap-3 py-3 px-2 -mx-2 rounded-lg text-left transition-colors ${
                        isSelected
                          ? 'bg-[#5C3DF5]/10'
                          : 'hover:bg-[#EBEBF0]/45 dark:hover:bg-[#1C1C1F]/80'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 text-white"
                          style={{ backgroundColor: color }}
                        >
                          {t.type === 'TRANSFER' ? (
                            <ArrowLeftRight className="w-4 h-4" />
                          ) : hasSplits ? (
                            <Split className="w-4 h-4" />
                          ) : cat ? (
                            <IvyIcon name={cat.icon} className="w-4 h-4" />
                          ) : t.type === 'INCOME' ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-sm font-semibold text-[#09090A] dark:text-[#FAFAFC] truncate">
                              {displayTitle}
                            </p>
                            {t.sharedSplit && (
                              <span
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#5C3DF5]/12 text-[10px] font-semibold text-[#5C3DF5] shrink-0"
                                title={`WG/Split: ${t.sharedSplit.partnerName} (${t.sharedSplit.partnerSharePct}%)`}
                              >
                                <Users className="w-2.5 h-2.5" />
                                {t.sharedSplit.partnerName} {t.sharedSplit.partnerSharePct}%
                              </span>
                            )}
                            {t.attachments && t.attachments.length > 0 && (
                              <span
                                className="inline-flex items-center gap-0.5 text-[10px] font-mono text-[#74747A] shrink-0"
                                title={isDe ? `${t.attachments.length} Anhang/Anhänge` : `${t.attachments.length} attachment(s)`}
                              >
                                <Paperclip className="w-3 h-3" />
                                {t.attachments.length}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-[#74747A] truncate">
                            <span
                              className="font-medium"
                              style={
                                data.features.showAccountColorsInTransactions && acc
                                  ? { color: acc.color }
                                  : undefined
                              }
                            >
                              {acc?.name ?? (isDe ? 'Konto' : 'Account')}
                            </span>
                            {t.type === 'TRANSFER' && toAcc && (
                              <>
                                <span aria-hidden="true">→</span>
                                <span>{toAcc.name}</span>
                              </>
                            )}
                            {t.type !== 'TRANSFER' && hasSplits && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#5C3DF5] font-medium">
                                  Split ({t.splits!.length})
                                </span>
                              </>
                            )}
                            {t.type !== 'TRANSFER' && !hasSplits && cat && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{cat.name}</span>
                              </>
                            )}
                            {t.tags && t.tags.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-[#5C3DF5] truncate">
                                  {t.tags.map((tg) => `#${tg}`).join(' ')}
                                </span>
                              </>
                            )}
                            {t.description && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{t.description}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <p
                          className={`text-sm font-mono tabular-nums font-bold ${
                            t.type === 'INCOME'
                              ? 'text-[#12B880]'
                              : t.type === 'EXPENSE'
                              ? 'text-[#09090A] dark:text-[#FAFAFC]'
                              : 'text-[#5C3DF5]'
                          }`}
                        >
                          {t.type === 'INCOME' ? '+' : t.type === 'EXPENSE' ? '-' : ''}
                          {formatMoney(t.amount, acc?.currency ?? data.settings.currency, {
                            showDecimals: data.features.showDecimalNumber,
                            hideBalance: data.settings.hideBalance,
                          })}
                        </p>
                        {t.type === 'TRANSFER' && toAcc && acc?.currency !== toAcc.currency && (
                          <p className="text-[11px] font-mono tabular-nums text-[#74747A]">
                            → {formatMoney(t.toAmount ?? t.amount, toAcc.currency, {
                              showDecimals: data.features.showDecimalNumber,
                              hideBalance: data.settings.hideBalance,
                            })}
                          </p>
                        )}
                      </div>
                    </button>

                    {showQuickRuleButton && !selectable && t.title && t.categoryId && t.type !== 'TRANSFER' && (
                      <button
                        type="button"
                        onClick={(e) => handleQuickRuleFromTx(e, t)}
                        title={lang === 'de' ? 'Auto-Regel aus dieser Buchung erstellen' : 'Create auto-category rule from this entry'}
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-lg text-[#74747A] hover:text-[#5C3DF5] hover:bg-[#5C3DF5]/10 transition-all shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
