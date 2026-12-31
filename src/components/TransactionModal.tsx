import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2, ArrowRight, Calculator, Split, Plus, X, Paperclip, Download, FileText, Users, Sparkles } from 'lucide-react';
import type { SplitPart, Transaction, TransactionAttachment, TransactionType } from '../types';
import { useWallet } from '../store/useWalletStore';
import { Modal } from './Modal';
import { IvyIcon } from './IvyIcon';
import { evaluateMathExpression, convertAmount, generateId } from '../utils/math';
import { toDateTimeLocalValue } from '../utils/format';
import { matchCategoryRule } from '../utils/rules';
import { isSafeAttachmentDataUrl, readReceiptFile } from '../utils/pin';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  initialType?: TransactionType;
  editing?: Transaction | null;
  defaultAccountId?: string;
}

const SUGGESTED_TAGS = ['steuer', 'werbungskosten', 'urlaub', 'erstattung', 'abo'];

export const TransactionModal: React.FC<TransactionModalProps> = ({
  open,
  onClose,
  initialType = 'EXPENSE',
  editing = null,
  defaultAccountId,
}) => {
  const { data, upsertTransaction, deleteTransaction, upsertCategoryRule, notify } = useWallet();
  const lang = data.settings.language === 'de' ? 'de' : 'en';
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

  // WG / Household Shared Split state (Improvement #8)
  const [wgSplitEnabled, setWgSplitEnabled] = useState(false);
  const [wgPartnerName, setWgPartnerName] = useState('');
  const [wgSharePct, setWgSharePct] = useState(50);

  const receiptInputRef = useRef<HTMLInputElement>(null);

  // Initialize form ONLY when modal opens or editing target changes (never wipe on background account array updates!)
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
      setWgSplitEnabled(Boolean(editing.sharedSplit));
      setWgPartnerName(editing.sharedSplit?.partnerName ?? '');
      setWgSharePct(editing.sharedSplit?.partnerSharePct ?? 50);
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
      setWgSplitEnabled(false);
      setWgPartnerName('');
      setWgSharePct(50);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, initialType, defaultAccountId]);

  useEffect(() => {
    if (!open || manualCategoryPicked || splitEnabled || type === 'TRANSFER') return;
    const matched = matchCategoryRule(title, description, type, data.categoryRules);
    if (matched) {
      const cat = data.categories.find((c) => c.id === matched.categoryId);
      if (cat) {
        setCategoryId(cat.id);
        setAutoMatchedLabel(lang === 'de' ? `Auto-Regel → ${cat.name}` : `Auto-matched via rule → ${cat.name}`);
        return;
      }
    }
    setAutoMatchedLabel('');
  }, [open, title, description, type, manualCategoryPicked, splitEnabled, data.categoryRules, data.categories, lang]);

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

  const knownPartners = useMemo(() => {
    const set = new Set<string>();
    for (const l of data.loans) {
      if (l.type === 'LEND' && l.name.startsWith('WG / ')) {
        set.add(l.name.replace(/^WG \/ /, '').trim());
      }
    }
    for (const t of data.transactions) {
      if (t.sharedSplit?.partnerName) set.add(t.sharedSplit.partnerName);
    }
    return Array.from(set).slice(0, 5);
  }, [data.loans, data.transactions]);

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
  const wgPartnerAmount =
    evaluatedAmount && evaluatedAmount > 0 ? Math.round(evaluatedAmount * (wgSharePct / 100) * 100) / 100 : 0;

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

  const handleCreateRuleFromCurrent = () => {
    if (!title.trim() || !categoryId || type === 'TRANSFER') return;
    const keyword = title.trim().split(/\s+/).slice(0, 2).join(' ').toLowerCase();
    upsertCategoryRule({
      pattern: keyword,
      matchMode: 'contains',
      categoryId,
      transactionType: type,
      enabled: true,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (evaluatedAmount === null || evaluatedAmount <= 0) {
      setError(lang === 'de' ? 'Bitte einen gültigen Betrag > 0 eingeben.' : 'Enter a valid amount greater than 0.');
      return;
    }
    if (!accountId) {
      setError(lang === 'de' ? 'Bitte ein Konto wählen.' : 'Please select an account.');
      return;
    }
    if (type === 'TRANSFER') {
      if (!toAccountId || toAccountId === accountId) {
        setError(lang === 'de' ? 'Bitte ein anderes Zielkonto wählen.' : 'Choose a different destination account for a transfer.');
        return;
      }
    }

    let finalSplits: SplitPart[] | undefined;
    if (type !== 'TRANSFER' && splitEnabled) {
      const validParts = splits.filter((s) => s.amount > 0);
      if (validParts.length < 2) {
        setError(lang === 'de' ? 'Mindestens zwei Split-Teile > 0 erforderlich.' : 'Add at least two split parts with amounts greater than 0.');
        return;
      }
      // Strict cent-exact check (<= 0.005)
      if (Math.abs(splitRemaining) > 0.005) {
        setError(
          lang === 'de'
            ? `Split-Beträge müssen exakt ${evaluatedAmount.toFixed(2)} ergeben (Rest: ${splitRemaining.toFixed(2)}).`
            : `Split parts must add up exactly to ${evaluatedAmount.toFixed(2)} (remaining: ${splitRemaining.toFixed(2)}).`
        );
        return;
      }
      finalSplits = validParts;
    }

    let finalToAmount: number | undefined;
    if (type === 'TRANSFER') {
      if (isCrossCurrency && toAmountInput.trim()) {
        const parsed = evaluateMathExpression(toAmountInput);
        if (parsed === null || parsed <= 0) {
          setError(lang === 'de' ? 'Ungültiger Zielbetrag.' : 'Enter a valid destination amount.');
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

    const finalSharedSplit =
      type === 'EXPENSE' && wgSplitEnabled && wgPartnerName.trim() && wgPartnerAmount > 0
        ? {
            partnerName: wgPartnerName.trim(),
            partnerSharePct: wgSharePct,
            partnerAmount: wgPartnerAmount,
            loanId: editing?.sharedSplit?.loanId,
            loanRecordId: editing?.sharedSplit?.loanRecordId,
          }
        : undefined;

    const parsedDate = dateTime ? new Date(dateTime) : new Date();
    const isoDate = Number.isNaN(parsedDate.getTime()) ? new Date().toISOString() : parsedDate.toISOString();
    upsertTransaction({
      id: editing?.id,
      type,
      accountId,
      amount: evaluatedAmount,
      toAccountId: type === 'TRANSFER' ? toAccountId : undefined,
      toAmount: finalToAmount,
      categoryId: type !== 'TRANSFER' && !finalSplits && categoryId ? categoryId : undefined,
      splits: finalSplits,
      sharedSplit: finalSharedSplit,
      tags: finalTags.length > 0 ? finalTags : undefined,
      attachments: attachments.length > 0 ? attachments : undefined,
      title: title.trim() || undefined,
      description: description.trim() || undefined,
      dateTime: isoDate,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? (lang === 'de' ? 'Buchung bearbeiten' : 'Edit Transaction') : lang === 'de' ? 'Neue Buchung' : 'New Transaction'}
    >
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
                {t === 'INCOME'
                  ? lang === 'de'
                    ? 'Einnahme'
                    : 'Income'
                  : t === 'EXPENSE'
                  ? lang === 'de'
                    ? 'Ausgabe'
                    : 'Expense'
                  : lang === 'de'
                  ? 'Umbuchung'
                  : 'Transfer'}
              </button>
            );
          })}
        </div>

        {/* Amount */}
        <div>
          <label className="block text-xs font-medium text-[#74747A] mb-1.5">
            {lang === 'de' ? 'Betrag' : 'Amount'} ({fromAcc?.currency ?? data.settings.currency})
          </label>
          <div className="relative">
            <input
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder={lang === 'de' ? '0,00 (z. B. 24 + 18,50)' : '0.00 (supports e.g. 24 + 18.5)'}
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
          <label className="block text-xs font-medium text-[#74747A] mb-1.5">
            {lang === 'de' ? 'Titel / Empfänger' : 'Title'}
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              type === 'TRANSFER'
                ? lang === 'de'
                  ? 'z. B. Sparrate Tagesgeld'
                  : 'e.g. Savings Deposit'
                : lang === 'de'
                ? 'z. B. REWE Wocheneinkauf'
                : 'e.g. Grocery Store'
            }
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
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {lang === 'de' ? 'Von Konto' : 'From Account'}
              </label>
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
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {lang === 'de' ? 'Auf Konto' : 'To Account'}
              </label>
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
                <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                  {lang === 'de' ? 'Konto' : 'Account'}
                </label>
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
                  <label className="block text-xs font-medium text-[#74747A]">
                    {lang === 'de' ? 'Kategorie' : 'Category'}
                  </label>
                  <button
                    type="button"
                    onClick={toggleSplitMode}
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                      splitEnabled ? 'text-[#5C3DF5]' : 'text-[#74747A] hover:text-[#5C3DF5]'
                    }`}
                  >
                    <Split className="w-3 h-3" />
                    {splitEnabled ? (lang === 'de' ? 'Einzelkategorie' : 'Single Category') : 'Split'}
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
                      <option value="">{lang === 'de' ? 'Ohne Kategorie' : 'Uncategorized'}</option>
                      {sortedCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      {autoMatchedLabel ? (
                        <p className="text-[11px] font-medium text-[#12B880]">{autoMatchedLabel}</p>
                      ) : (
                        <span />
                      )}
                      {title.trim() && categoryId && (
                        <button
                          type="button"
                          onClick={handleCreateRuleFromCurrent}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5C3DF5] hover:underline"
                        >
                          <Sparkles className="w-3 h-3" />
                          {lang === 'de' ? 'Als Auto-Regel merken' : 'Save as rule'}
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="px-3 py-2 rounded-lg border border-[#5C3DF5]/30 bg-[#5C3DF5]/8 text-xs font-semibold text-[#5C3DF5]">
                    {lang === 'de' ? `Aufgeteilt auf ${splits.length} Kategorien` : `Split across ${splits.length} categories`}
                  </p>
                )}
              </div>
            </div>

            {splitEnabled && (
              <div className="rounded-xl border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#09090A] dark:text-[#FAFAFC]">
                    {lang === 'de' ? 'Aufteilung nach Kategorien' : 'Split Breakdown'}
                  </span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      Math.abs(splitRemaining) <= 0.005 ? 'text-[#12B880]' : 'text-[#F57A3D]'
                    }`}
                  >
                    {lang === 'de' ? 'Rest' : 'Remaining'}: {splitRemaining.toFixed(2)}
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
                      <option value="">{lang === 'de' ? 'Ohne Kategorie' : 'Uncategorized'}</option>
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
                    {lang === 'de' ? 'Split-Zeile hinzufügen' : 'Add Split Row'}
                  </button>
                  {Math.abs(splitRemaining) > 0.005 && splits.length > 0 && (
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
                      {lang === 'de' ? 'Rest in letzte Zeile füllen' : 'Fill remaining into last row'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* WG / Partner Shared Expense Split (Improvement #8) */}
            {type === 'EXPENSE' && (
              <div className="rounded-xl border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] p-3 space-y-2.5">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#09090A] dark:text-[#FAFAFC]">
                    <Users className="w-3.5 h-3.5 text-[#5C3DF5]" />
                    {lang === 'de' ? 'Mit Partner / WG teilen (Ausgleich automatisch)' : 'Split with Partner / Roommate (auto-track owed)'}
                  </span>
                  <input
                    type="checkbox"
                    checked={wgSplitEnabled}
                    onChange={(e) => setWgSplitEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#5C3DF5]"
                  />
                </label>

                {wgSplitEnabled && (
                  <div className="space-y-2 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <input
                          type="text"
                          value={wgPartnerName}
                          onChange={(e) => setWgPartnerName(e.target.value)}
                          placeholder={lang === 'de' ? 'Name (z. B. Alex)' : 'Partner name (e.g. Alex)'}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] text-xs"
                        />
                        {knownPartners.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {knownPartners.map((p) => (
                              <button
                                key={p}
                                type="button"
                                onClick={() => setWgPartnerName(p)}
                                className="text-[10px] px-1.5 py-0.5 rounded bg-[#5C3DF5]/10 text-[#5C3DF5] font-semibold"
                              >
                                {p}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {[50, 33, 25].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setWgSharePct(pct)}
                            className={`px-2 py-1.5 rounded-md text-xs font-mono font-semibold border ${
                              wgSharePct === pct
                                ? 'bg-[#5C3DF5] text-white border-[#5C3DF5]'
                                : 'border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A]'
                            }`}
                          >
                            {pct}%
                          </button>
                        ))}
                        <input
                          type="number"
                          min="1"
                          max="100"
                          value={wgSharePct}
                          onChange={(e) => setWgSharePct(Math.min(100, Math.max(1, parseInt(e.target.value, 10) || 50)))}
                          className="w-16 px-2 py-1.5 rounded-md border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] text-xs font-mono text-right"
                        />
                      </div>
                    </div>
                    <p className="text-[11px] text-[#74747A]">
                      {lang === 'de'
                        ? `${wgPartnerName || 'Partner'} schuldet dir ${wgPartnerAmount.toFixed(2)} ${fromAcc?.currency ?? data.settings.currency} (wird automatisch unter Kredite verbucht).`
                        : `${wgPartnerName || 'Partner'} owes you ${wgPartnerAmount.toFixed(2)} ${fromAcc?.currency ?? data.settings.currency} (automatically tracked in Loans).`}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Cross-currency transfer receive amount */}
        {isCrossCurrency && toAcc && (
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              {lang === 'de'
                ? `Empfangener Betrag (${toAcc.currency}) — leer lassen für Auto-Umrechnung`
                : `Received Amount (${toAcc.currency}) — leave blank to auto-convert`}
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
          <label className="block text-xs font-medium text-[#74747A]">
            {lang === 'de' ? 'Tags (optional, z. B. #steuer, #werbungskosten)' : 'Tags (optional, e.g. #tax, #vacation)'}
          </label>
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
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              {lang === 'de' ? 'Datum & Uhrzeit' : 'Date & Time'}
            </label>
            <input
              type="datetime-local"
              value={dateTime}
              onChange={(e) => setDateTime(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              {lang === 'de' ? 'Notiz (optional)' : 'Note (optional)'}
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={lang === 'de' ? 'Beleg-Notiz, Details…' : 'Receipt note, details...'}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm focus:outline-none focus:ring-2 focus:ring-[#5C3DF5]/40"
            />
          </div>
        </div>

        {/* Receipts / Attachments */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-[#74747A]">
              {lang === 'de' ? 'Belege / PDFs (lokal in IndexedDB)' : 'Receipts / PDFs (stored locally in IndexedDB)'}
            </label>
            <button
              type="button"
              onClick={() => receiptInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
            >
              <Paperclip className="w-3.5 h-3.5" />
              {lang === 'de' ? 'Foto / PDF anhängen' : 'Attach Photo / PDF'}
            </button>
            <input
              ref={receiptInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,application/pdf"
              multiple
              onChange={handleAttachReceipts}
              className="hidden"
            />
          </div>

          {attachments.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {attachments.map((att) => {
                const safeUrl = isSafeAttachmentDataUrl(att.dataUrl) ? att.dataUrl : null;
                return (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {safeUrl && att.mimeType.startsWith('image/') ? (
                        <img src={safeUrl} alt={att.name} className="w-8 h-8 rounded object-cover shrink-0" />
                      ) : (
                        <FileText className="w-6 h-6 text-[#5C3DF5] shrink-0" />
                      )}
                      <span className="text-xs font-medium truncate">{att.name}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          download={att.name}
                          aria-label={`Download ${att.name}`}
                          className="p-1 text-[#74747A] hover:text-[#5C3DF5]"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                      )}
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
                );
              })}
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
              {lang === 'de' ? 'Löschen' : 'Delete'}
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
              {lang === 'de' ? 'Abbrechen' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#5C3DF5] hover:bg-[#4D33CC] transition-colors"
            >
              {editing ? (lang === 'de' ? 'Änderungen speichern' : 'Save Changes') : lang === 'de' ? 'Buchung speichern' : 'Add Transaction'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
