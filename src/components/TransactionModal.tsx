import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2, ArrowRight, Calculator, Split, Plus, X, Paperclip, Download, FileText } from 'lucide-react';
import type { SplitPart, Transaction, TransactionAttachment, TransactionType } from '../types';
import { useWallet } from '../store/useWalletStore';
import { Modal } from './Modal';
import { IvyIcon } from './IvyIcon';
import { evaluateMathExpression, convertAmount, generateId } from '../utils/math';
import { toDateTimeLocalValue } from '../utils/format';
import { matchCategoryRule } from '../utils/rules';
import { readReceiptFile } from '../utils/pin';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  initialType?: TransactionType;
  editing?: Transaction | null;
  defaultAccountId?: string;
}

const SUGGESTED_TAGS = ['steuer', 'urlaub', 'erstattung', 'abo'];

export const TransactionModal: React.FC<TransactionModalProps> = ({
  open,
  onClose,
  initialType = 'EXPENSE',
  editing = null,
  defaultAccountId,
}) => {
  const { data, upsertTransaction, deleteTransaction, notify } = useWallet();
  const [type, setType] = useState<TransactionType>(initialType);
  const [amountInput, setAmountInput] = useState('');
  const [toAmountInput, setToAmountInput] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splits, setSplits] = useState<SplitPart[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [attachments, setAttachments] = useState<TransactionAttachment[]>([]);
  const [manualCategoryPicked, setManualCategoryPicked] = useState(false);
  const [autoMatchedLabel, setAutoMatchedLabel] = useState('');
  const [dateTime, setDateTime] = useState(toDateTimeLocalValue());
  const [error, setError] = useState('');
  const receiptInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setError('');
    setAutoMatchedLabel('');
    setTagDraft('');
    if (editing) {
      setType(editing.type);
      setAmountInput(String(editing.amount));
      setToAmountInput(editing.toAmount ? String(editing.toAmount) : '');
      setTitle(editing.title ?? '');
      setDescription(editing.description ?? '');
      setAccountId(editing.accountId);
      setToAccountId(editing.toAccountId ?? data.accounts.find((a) => a.id !== editing.accountId)?.id ?? '');
      setCategoryId(editing.categoryId ?? '');
      const hasSplits = Boolean(editing.splits && editing.splits.length > 0);
      setSplitEnabled(hasSplits);
      setSplits(hasSplits ? editing.splits! : []);
      setTags(editing.tags ?? []);
      setAttachments(editing.attachments ?? []);
      setManualCategoryPicked(Boolean(editing.categoryId) || hasSplits);
      setDateTime(toDateTimeLocalValue(editing.dateTime));
    } else {
      const firstAcc = defaultAccountId ?? data.accounts[0]?.id ?? '';
      const secondAcc = data.accounts.find((a) => a.id !== firstAcc)?.id ?? '';
      setType(initialType);
      setAmountInput('');
      setToAmountInput('');
      setTitle('');
      setDescription('');
      setAccountId(firstAcc);
      setToAccountId(secondAcc);
      setCategoryId('');
      setSplitEnabled(false);
      setSplits([]);
      setTags([]);
      setAttachments([]);
      setManualCategoryPicked(false);
      setDateTime(toDateTimeLocalValue());
    }
  }, [open, editing, initialType, defaultAccountId, data.accounts]);

  useEffect(() => {
    if (!open || manualCategoryPicked || splitEnabled || type === 'TRANSFER') return;
    const matched = matchCategoryRule(title, description, type, data.categoryRules);
    if (matched) {
      const cat = data.categories.find((c) => c.id === matched.categoryId);
      if (cat) {
        setCategoryId(cat.id);
        setAutoMatchedLabel(`Auto-matched via rule → ${cat.name}`);
        return;
      }
    }
    setAutoMatchedLabel('');
  }, [open, title, description, type, manualCategoryPicked, splitEnabled, data.categoryRules, data.categories]);

  const sortedCategories = useMemo(() => {
    const list = [...data.categories];
    if (data.features.sortCategoriesAscending) {
      list.sort((a, b) => a.name.localeCompare(b.name));
    } else {
      list.sort((a, b) => a.orderNum - b.orderNum);
    }
    return list;
  }, [data.categories, data.features.sortCategoriesAscending]);

  const knownTags = useMemo(() => {
    const set = new Set<string>(SUGGESTED_TAGS);
    for (const trn of data.transactions) {
      for (const tg of trn.tags ?? []) set.add(tg);
    }
    return Array.from(set).filter((tg) => !tags.includes(tg)).slice(0, 6);
  }, [data.transactions, tags]);

  const titleSuggestions = useMemo(() => {
    if (!data.features.showTitleSuggestions || !title.trim()) return [];
    const q = title.trim().toLowerCase();
    const seen = new Set<string>();
    const matches: string[] = [];
    for (const t of data.transactions) {
      if (!t.title) continue;
      const key = t.title.toLowerCase();
      if (key.includes(q) && key !== q && !seen.has(key)) {
        seen.add(key);
        matches.push(t.title);
      }
      if (matches.length >= 4) break;
    }
    return matches;
  }, [data.transactions, data.features.showTitleSuggestions, title]);

  const fromAcc = data.accounts.find((a) => a.id === accountId);
  const toAcc = data.accounts.find((a) => a.id === toAccountId);
  const isCrossCurrency = type === 'TRANSFER' && fromAcc && toAcc && fromAcc.currency !== toAcc.currency;

  const evaluatedAmount = evaluateMathExpression(amountInput);
  const hasMathOperator = /[+\-*/()]/.test(amountInput);

  const splitSum = splits.reduce((sum, s) => sum + (Number.isFinite(s.amount) ? s.amount : 0), 0);
  const splitRemaining = evaluatedAmount !== null ? Math.round((evaluatedAmount - splitSum) * 100) / 100 : 0;

  const addTag = (raw: string) => {
    const cleaned = raw.replace(/^#+/, '').trim().toLowerCase().replace(/\s+/g, '-');
    if (!cleaned) return;
    if (!tags.includes(cleaned)) {
      setTags((prev) => [...prev, cleaned]);
    }
    setTagDraft('');
  };

  const handleAttachReceipts = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    try {
      const processed: TransactionAttachment[] = [];
      for (const file of files.slice(0, 4)) {
        const res = await readReceiptFile(file);
        processed.push({ id: generateId(), ...res });
      }
      setAttachments((prev) => [...prev, ...processed]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not attach receipt', 'error');
    }
  };

  const toggleSplitMode = () => {
    if (!splitEnabled) {
      const base = evaluatedAmount && evaluatedAmount > 0 ? evaluatedAmount : 0;
      const half = Math.round((base / 2) * 100) / 100;
      const rest = Math.round((base - half) * 100) / 100;
      setSplits([
        { id: generateId(), categoryId: categoryId || sortedCategories[0]?.id, amount: half },
        { id: generateId(), categoryId: sortedCategories[1]?.id ?? sortedCategories[0]?.id, amount: rest },
      ]);
      setSplitEnabled(true);
    } else {
      setSplitEnabled(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (evaluatedAmount === null || evaluatedAmount <= 0) {
      setError('Enter a valid amount greater than 0.');
      return;
    }
    if (!accountId) {
      setError('Please select an account.');
      return;
    }
    if (type === 'TRANSFER') {
      if (!toAccountId || toAccountId === accountId) {
        setError('Choose a different destination account for a transfer.');
        return;
      }
    }

    let finalSplits: SplitPart[] | undefined;
    if (type !== 'TRANSFER' && splitEnabled) {
      const validParts = splits.filter((s) => s.amount > 0);
      if (validParts.length < 2) {
        setError('Add at least two split parts with amounts greater than 0.');
        return;
      }
      if (Math.abs(splitRemaining) > 0.02) {
        setError(`Split parts must add up to ${evaluatedAmount.toFixed(2)} (remaining: ${splitRemaining.toFixed(2)}).`);
        return;
      }
      finalSplits = validParts;
    }

    let finalToAmount: number | undefined;
    if (type === 'TRANSFER') {
      if (isCrossCurrency && toAmountInput.trim()) {
        const parsed = evaluateMathExpression(toAmountInput);
        if (parsed === null || parsed <= 0) {
          setError('Enter a valid destination amount.');
          return;
        }
        finalToAmount = parsed;
      } else if (isCrossCurrency && fromAcc && toAcc) {
        finalToAmount = Math.round(convertAmount(evaluatedAmount, fromAcc.currency, toAcc.currency, data.exchangeRates) * 100) / 100;
      } else {
        finalToAmount = evaluatedAmount;
      }
    }

    const pendingTag = tagDraft.replace(/^#+/, '').trim().toLowerCase().replace(/\s+/g, '-');
    const finalTags = pendingTag && !tags.includes(pendingTag) ? [...tags, pendingTag] : tags;

    const isoDate = dateTime ? new Date(dateTime).toISOString() : new Date().toISOString();
    upsertTransaction({
      id: editing?.id,
      type,
      accountId,
      amount: evaluatedAmount,
      toAccountId: type === 'TRANSFER' ? toAccountId : undefined,
      toAmount: finalToAmount,
      categoryId: type !== 'TRANSFER' && !finalSplits && categoryId ? categoryId : undefined,
      splits: finalSplits,
      tags: finalTags.length > 0 ? finalTags : undefined,
      attachments: attachments.length > 0 ? attachments : undefined,
      title: title.trim() || undefined,
      description: description.trim() || undefined,
      dateTime: isoDate,
    });
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Edit Transaction' : 'New Transaction'}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Segmented Type Selector */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F]">
          {(['EXPENSE', 'INCOME', 'TRANSFER'] as const).map((t) => {
            const active = type === t;
            const activeClass =
              t === 'INCOME'
                ? 'bg-[#12B880] text-white'
                : t === 'EXPENSE'
                ? 'bg-[#F53D3D] text-white'
                : 'bg-[#5C3DF5] text-white';
            return (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  active ? activeClass : 'text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]'
                }`}
              >
                {t === 'INCOME' ? 'Income' : t === 'EXPENSE' ? 'Expense' : 'Transfer'}
              </button>
            );
          })}
        </div>

        {/* Amount */}
        <div>
          <label className="block text-xs font-medium text-[#74747A] mb-1.5">
            Amount ({fromAcc?.currency ?? data.settings.currency})
          </label>
          <div className="relative">
            <input
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0.00 (supports e.g. 24 + 18.5)"
              autoFocus
              className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-lg font-bold font-mono tabular-nums text-[#09090A] dark:text-[#FAFAFC] focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
            />
            <Calculator className="w-4 h-4 text-[#74747A] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
          {hasMathOperator && evaluatedAmount !== null && (
            <p className="mt-1 text-xs text-[#74747A] font-mono tabular-nums">
              = {evaluatedAmount.toFixed(2)} {fromAcc?.currency ?? data.settings.currency}
            </p>
          )}
        </div>

        {/* Title */}
        <div className="relative">
          <label className="block text-xs font-medium text-[#74747A] mb-1.5">Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={type === 'TRANSFER' ? 'e.g. Savings Deposit' : 'e.g. Trader Joe’s Groceries'}
            className="w-full px-3.5 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm text-[#09090A] dark:text-[#FAFAFC] focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
          />
          {titleSuggestions.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {titleSuggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setTitle(s)}
                  className="text-xs px-2 py-1 rounded bg-[#EBEBF0]/70 dark:bg-[#232327] text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#5C3DF5]/15 transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Account(s) & Category / Split */}
        {type === 'TRANSFER' ? (
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-2 items-end">
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">From Account</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
              >
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </select>
            </div>
            <ArrowRight className="w-4 h-4 text-[#74747A] hidden sm:block mb-2.5" />
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">To Account</label>
              <select
                value={toAccountId}
                onChange={(e) => setToAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
              >
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#74747A] mb-1.5">Account</label>
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
                >
                  {data.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-[#74747A]">Category</label>
                  <button
                    type="button"
                    onClick={toggleSplitMode}
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                      splitEnabled ? 'text-[#5C3DF5]' : 'text-[#74747A] hover:text-[#5C3DF5]'
                    }`}
                  >
                    <Split className="w-3 h-3" />
                    {splitEnabled ? 'Single Category' : 'Split'}
                  </button>
                </div>

                {!splitEnabled ? (
                  <>
                    <select
                      value={categoryId}
                      onChange={(e) => {
                        setCategoryId(e.target.value);
                        setManualCategoryPicked(true);
                        setAutoMatchedLabel('');
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
                    >
                      <option value="">Uncategorized</option>
                      {sortedCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    {autoMatchedLabel && (
                      <p className="mt-1 text-[11px] font-medium text-[#12B880]">{autoMatchedLabel}</p>
                    )}
                  </>
                ) : (
                  <p className="px-3 py-2 rounded-lg border border-[#5C3DF5]/30 bg-[#5C3DF5]/8 text-xs font-semibold text-[#5C3DF5]">
                    Split across {splits.length} categories
                  </p>
                )}
              </div>
            </div>

            {splitEnabled && (
              <div className="rounded-xl border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#09090A] dark:text-[#FAFAFC]">Split Breakdown</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      Math.abs(splitRemaining) <= 0.02 ? 'text-[#12B880]' : 'text-[#F57A3D]'
                    }`}
                  >
                    Remaining: {splitRemaining.toFixed(2)}
                  </span>
                </div>

                {splits.map((part, idx) => (
                  <div key={part.id} className="flex items-center gap-2">
                    <select
                      value={part.categoryId ?? ''}
                      onChange={(e) =>
                        setSplits((prev) =>
                          prev.map((s) => (s.id === part.id ? { ...s, categoryId: e.target.value || undefined } : s))
                        )
                      }
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] text-xs"
                    >
                      <option value="">Uncategorized</option>
                      {sortedCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={part.amount || ''}
                      onChange={(e) =>
                        setSplits((prev) =>
                          prev.map((s) =>
                            s.id === part.id ? { ...s, amount: Math.max(0, parseFloat(e.target.value) || 0) } : s
                          )
                        )
                      }
                      placeholder="0.00"
                      className="w-24 px-2.5 py-1.5 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] text-xs font-mono tabular-nums text-right"
                    />
                    {splits.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setSplits((prev) => prev.filter((s) => s.id !== part.id))}
                        className="p-1 text-[#74747A] hover:text-[#F53D3D]"
                        aria-label={`Remove split row ${idx + 1}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setSplits((prev) => [
                        ...prev,
                        {
                          id: generateId(),
                          categoryId: sortedCategories[0]?.id,
                          amount: Math.max(0, splitRemaining),
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#5C3DF5] hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Split Row
                  </button>
                  {Math.abs(splitRemaining) > 0.01 && splits.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSplits((prev) =>
                          prev.map((s, idx) =>
                            idx === prev.length - 1
                              ? { ...s, amount: Math.max(0, Math.round((s.amount + splitRemaining) * 100) / 100) }
                              : s
                          )
                        )
                      }
                      className="text-[11px] font-semibold text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]"
                    >
                      Fill remaining into last row
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Cross-currency transfer receive amount */}
        {isCrossCurrency && toAcc && (
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              Received Amount ({toAcc.currency}) — leave blank to auto-convert
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={toAmountInput}
              onChange={(e) => setToAmountInput(e.target.value)}
              placeholder={
                evaluatedAmount && fromAcc
                  ? String(Math.round(convertAmount(evaluatedAmount, fromAcc.currency, toAcc.currency, data.exchangeRates) * 100) / 100)
                  : '0.00'
              }
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
            />
          </div>
        )}

        {/* Category quick pick */}
        {type !== 'TRANSFER' && !splitEnabled && sortedCategories.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {sortedCategories.slice(0, 8).map((c) => {
              const selected = categoryId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCategoryId(selected ? '' : c.id);
                    setManualCategoryPicked(!selected);
                    setAutoMatchedLabel('');
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                    selected
                      ? 'border-transparent text-white'
                      : 'border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]'
                  }`}
                  style={selected ? { backgroundColor: c.color } : undefined}
                >
                  <IvyIcon name={c.icon} className="w-3 h-3" />
                  <span className="truncate max-w-[100px]">{c.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Tags (#steuer, #urlaub, ...) */}
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-[#74747A]">Tags (optional, e.g. #steuer, #urlaub)</label>
          <div className="flex flex-wrap items-center gap-1.5">
            {tags.map((tg) => (
              <span
                key={tg}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#5C3DF5]/12 text-[#5C3DF5] text-xs font-mono font-semibold"
              >
                #{tg}
                <button
                  type="button"
                  onClick={() => setTags((prev) => prev.filter((item) => item !== tg))}
                  aria-label={`Remove tag ${tg}`}
                  className="hover:text-[#F53D3D]"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            <input
              type="text"
              value={tagDraft}
              onChange={(e) => {
                const v = e.target.value;
                if (v.endsWith(',')) {
                  addTag(v.slice(0, -1));
                } else {
                  setTagDraft(v);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addTag(tagDraft);
                }
              }}
              placeholder="#tag + Enter"
              className="flex-1 min-w-[120px] px-2.5 py-1.5 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
            />
          </div>
          {knownTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {knownTags.map((tg) => (
                <button
                  key={tg}
                  type="button"
                  onClick={() => addTag(tg)}
                  className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A] hover:text-[#5C3DF5] hover:border-[#5C3DF5]/40"
                >
                  +{tg}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Date, Note & Receipt Attachments */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">Date & Time</label>
            <input
              type="datetime-local"
              value={dateTime}
              onChange={(e) => setDateTime(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">Note (optional)</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Receipt note, details..."
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
            />
          </div>
        </div>

        {/* Receipts / Attachments (IndexedDB + E2EE Vault) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-[#74747A]">Receipts / PDFs (stored locally in IndexedDB)</label>
            <button
              type="button"
              onClick={() => receiptInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
            >
              <Paperclip className="w-3.5 h-3.5" />
              Attach Photo / PDF
            </button>
            <input
              ref={receiptInputRef}
              type="file"
              accept="image/*,application/pdf"
              multiple
              onChange={handleAttachReceipts}
              className="hidden"
            />
          </div>

          {attachments.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {att.mimeType.startsWith('image/') ? (
                      <img src={att.dataUrl} alt={att.name} className="w-8 h-8 rounded object-cover shrink-0" />
                    ) : (
                      <FileText className="w-6 h-6 text-[#5C3DF5] shrink-0" />
                    )}
                    <span className="text-xs font-medium truncate">{att.name}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <a
                      href={att.dataUrl}
                      download={att.name}
                      aria-label={`Download ${att.name}`}
                      className="p-1 text-[#74747A] hover:text-[#5C3DF5]"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                      aria-label={`Remove ${att.name}`}
                      className="p-1 text-[#74747A] hover:text-[#F53D3D]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {error && <p className="text-xs font-medium text-[#F53D3D]">{error}</p>}

        <div className="flex items-center justify-between pt-2 border-t border-[#EBEBF0] dark:border-[#2A2A2E]">
          {editing ? (
            <button
              type="button"
              onClick={() => {
                deleteTransaction(editing.id);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#F53D3D] hover:bg-[#F53D3D]/10 transition-colors"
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
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-[#74747A] hover:bg-[#EBEBF0]/70 dark:hover:bg-[#232327] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#5C3DF5] hover:bg-[#4D33CC] transition-colors"
            >
              {editing ? 'Save Changes' : 'Add Transaction'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
