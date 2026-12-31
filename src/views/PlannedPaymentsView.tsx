import React, { useEffect, useMemo, useState } from 'react';
import { Check, FastForward, Pencil, Plus, Repeat, Trash2, TrendingUp } from 'lucide-react';
import type { IntervalType, PlannedPaymentRule, TransactionType } from '../types';
import { useWallet } from '../store/useWalletStore';
import { advanceDate, getPlannedStatus } from '../utils/math';
import { formatMoney, formatShortDate } from '../utils/format';
import { detectSubscriptions } from '../utils/subscriptions';
import { Modal } from '../components/Modal';
import { useT } from '../i18n/translations';

export const PlannedPaymentsView: React.FC = () => {
  const { data, upsertPlannedRule, deletePlannedRule, payPlannedRule, skipPlannedRule, notify } = useWallet();
  const { lang } = useT();
  const isDe = lang === 'de';

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PlannedPaymentRule | null>(null);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<TransactionType>('EXPENSE');
  const [accountId, setAccountId] = useState(data.accounts[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState('');
  const [oneTime, setOneTime] = useState(false);
  const [intervalN, setIntervalN] = useState('1');
  const [intervalType, setIntervalType] = useState<IntervalType>('MONTH');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));

  useEffect(() => {
    if (!accountId && data.accounts.length > 0) {
      setAccountId(data.accounts[0].id);
    } else if (accountId && !data.accounts.some((a) => a.id === accountId)) {
      setAccountId(data.accounts[0]?.id ?? '');
    }
  }, [data.accounts, accountId]);

  const subscriptions = useMemo(
    () =>
      detectSubscriptions({
        transactions: data.transactions,
        plannedRules: data.plannedPaymentRules,
        accounts: data.accounts,
        baseCurrency: data.settings.currency,
        exchangeRates: data.exchangeRates,
        lang,
      }),
    [data.transactions, data.plannedPaymentRules, data.accounts, data.settings.currency, data.exchangeRates, lang]
  );

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setAmount('');
    setType('EXPENSE');
    setAccountId(data.accounts[0]?.id ?? '');
    setCategoryId('');
    setOneTime(false);
    setIntervalN('1');
    setIntervalType('MONTH');
    setStartDate(new Date().toISOString().slice(0, 10));
    setModalOpen(true);
  };

  const openEdit = (rule: PlannedPaymentRule) => {
    setEditing(rule);
    setTitle(rule.title ?? '');
    setAmount(String(rule.amount));
    setType(rule.type);
    setAccountId(rule.accountId);
    setCategoryId(rule.categoryId ?? '');
    setOneTime(rule.oneTime);
    setIntervalN(String(rule.intervalN));
    setIntervalType(rule.intervalType);
    const parsedRuleDate = new Date(rule.startDate);
    setStartDate(
      Number.isNaN(parsedRuleDate.getTime()) ? new Date().toISOString().slice(0, 10) : rule.startDate.slice(0, 10)
    );
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(amount);
    if (!Number.isFinite(num) || num <= 0 || !accountId) return;
    const parsedStart = startDate ? new Date(`${startDate}T09:00:00`) : new Date();
    const safeStartIso = Number.isNaN(parsedStart.getTime()) ? new Date().toISOString() : parsedStart.toISOString();

    upsertPlannedRule({
      id: editing?.id,
      title: title.trim() || (isDe ? 'Geplante Zahlung' : 'Planned Payment'),
      amount: num,
      type,
      accountId,
      categoryId: categoryId || undefined,
      oneTime,
      intervalN: Math.max(1, parseInt(intervalN, 10) || 1),
      intervalType,
      startDate: safeStartIso,
    });
    setModalOpen(false);
  };

  const fmt = (val: number) =>
    formatMoney(val, data.settings.currency, {
      showDecimals: data.features.showDecimalNumber,
      hideBalance: data.settings.hideBalance,
    });

  const sorted = [...data.plannedPaymentRules].sort(
    (a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
  );

  const formatCadence = (rule: PlannedPaymentRule) => {
    if (rule.oneTime) return isDe ? 'Einmalig' : 'One-time';
    const n = rule.intervalN;
    if (isDe) {
      const unitMap: Record<IntervalType, [string, string]> = {
        DAY: ['Tag', 'Tage'],
        WEEK: ['Woche', 'Wochen'],
        MONTH: ['Monat', 'Monate'],
        YEAR: ['Jahr', 'Jahre'],
      };
      const [sing, plur] = unitMap[rule.intervalType];
      return n === 1 ? `Jeden ${sing}` : `Alle ${n} ${plur}`;
    }
    return `Every ${n} ${rule.intervalType.toLowerCase()}${n > 1 ? 's' : ''}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">
            {isDe ? 'Geplante Zahlungen & Abos' : 'Planned Payments & Subscriptions'}
          </h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            {isDe
              ? 'Plane wiederkehrende Fixkosten, überwache deine Abo-Kosten und erkenne Preiserhöhungen.'
              : 'Schedule recurring bills, track subscription burn rate, and catch price increases.'}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          {isDe ? 'Zahlung planen' : 'Add Planned Payment'}
        </button>
      </div>

      {/* Subscription Radar / Abo-Detektor */}
      {subscriptions.items.length > 0 && (
        <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Repeat className="w-4 h-4 text-[#5C3DF5] shrink-0" />
              <div>
                <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
                  {isDe ? `Abo-Radar (${subscriptions.items.length})` : `Subscription Radar (${subscriptions.items.length})`}
                </h2>
                <p className="text-xs text-[#74747A]">
                  {isDe
                    ? 'Automatisch erkannte Abos & Fixkosten aus deinen Buchungen und Daueraufträgen.'
                    : 'Detected recurring charges across your history and planned bills.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <div>
                <span className="text-[#74747A]">{isDe ? 'Monatlich: ' : 'Monthly: '}</span>
                <span className="font-mono tabular-nums font-bold text-[#09090A] dark:text-[#FAFAFC]">
                  {fmt(subscriptions.monthlyTotal)}
                </span>
              </div>
              <div>
                <span className="text-[#74747A]">{isDe ? 'Jährlich: ' : 'Annual: '}</span>
                <span className="font-mono tabular-nums font-bold text-[#5C3DF5]">
                  {fmt(subscriptions.annualTotal)}/{isDe ? 'Jahr' : 'yr'}
                </span>
              </div>
            </div>
          </div>

          <div className="divide-y divide-[#EBEBF0] dark:divide-[#242428]">
            {subscriptions.items.slice(0, 6).map((sub) => (
              <div key={sub.key} className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold text-[#09090A] dark:text-[#FAFAFC] truncate">{sub.title}</p>
                    {sub.priceChangePct && sub.priceChangePct > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-bold text-[#F57A3D]">
                        <TrendingUp className="w-3 h-3" />+{sub.priceChangePct}% {isDe ? 'Preisanstieg' : 'price hike'}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#74747A]">
                    {sub.cadenceLabel} · {fmt(sub.annualTotal)}/{isDe ? 'Jahr' : 'yr'} · {isDe ? 'Zuletzt' : 'Last'}{' '}
                    {formatShortDate(sub.lastChargedAt, lang)}
                  </p>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="text-xs font-mono tabular-nums font-bold text-[#09090A] dark:text-[#FAFAFC]">
                    {fmt(sub.monthlyEquivalent)}/{isDe ? 'Monat' : 'mo'}
                  </span>
                  {!sub.isTrackedInPlanned && (
                    <button
                      type="button"
                      onClick={() => {
                        const nowMs = Date.now();
                        let nextIso = advanceDate(sub.lastChargedAt, 1, sub.cadence);
                        let guard = 0;
                        while (new Date(nextIso).getTime() <= nowMs && guard < 120) {
                          nextIso = advanceDate(nextIso, 1, sub.cadence);
                          guard++;
                        }
                        if (new Date(nextIso).getTime() <= nowMs) {
                          nextIso = advanceDate(new Date().toISOString(), 1, sub.cadence);
                        }
                        upsertPlannedRule({
                          title: sub.title,
                          amount: sub.originalAmount ?? sub.latestAmount,
                          type: 'EXPENSE',
                          accountId: sub.accountId,
                          categoryId: sub.categoryId,
                          oneTime: false,
                          intervalN: 1,
                          intervalType: sub.cadence,
                          startDate: nextIso,
                        });
                        notify(
                          isDe
                            ? `${sub.title} zu geplanten Zahlungen hinzugefügt`
                            : `Added ${sub.title} to Planned Payments`,
                          'success'
                        );
                      }}
                      className="px-2.5 py-1 rounded text-[11px] font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] text-[#5C3DF5] hover:bg-[#5C3DF5]/10"
                    >
                      {isDe ? '+ Verfolgen' : '+ Track'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {sorted.length === 0 ? (
        <div className="py-16 px-4 text-center rounded-xl border border-dashed border-[#CBCBD6] dark:border-[#303033]">
          <p className="text-sm font-semibold text-[#09090A] dark:text-[#FAFAFC]">
            {isDe ? 'Keine geplanten Zahlungen' : 'No planned payments'}
          </p>
          <p className="mt-1 text-xs text-[#74747A]">
            {isDe
              ? 'Lege wiederkehrende Rechnungen oder Gehaltseingänge an, damit nichts untergeht.'
              : 'Add recurring bills or upcoming income so nothing slips by.'}
          </p>
        </div>
      ) : (
        <div className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] divide-y divide-[#EBEBF0] dark:divide-[#242428]">
          {sorted.map((rule) => {
            const status = getPlannedStatus(rule);
            const acc = data.accounts.find((a) => a.id === rule.accountId);
            const cat = rule.categoryId ? data.categories.find((c) => c.id === rule.categoryId) : undefined;
            const cadence = formatCadence(rule);

            return (
              <div key={rule.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC] truncate">
                    {rule.title || (isDe ? 'Geplante Zahlung' : 'Planned Payment')}
                  </p>
                  <p className="text-xs text-[#74747A] mt-0.5">
                    <span
                      className={
                        status === 'overdue'
                          ? 'text-[#F53D3D] font-semibold'
                          : status === 'upcoming'
                          ? 'text-[#F57A3D] font-semibold'
                          : ''
                      }
                    >
                      {status === 'overdue'
                        ? isDe
                          ? 'Überfällig'
                          : 'Overdue'
                        : status === 'upcoming'
                        ? isDe
                          ? 'Bald fällig'
                          : 'Due soon'
                        : isDe
                        ? 'Geplant'
                        : 'Scheduled'}
                    </span>
                    {' · '}
                    {formatShortDate(rule.startDate, lang)}
                    {' · '}
                    {cadence}
                    {acc ? ` · ${acc.name}` : ''}
                    {cat ? ` · ${cat.name}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`text-sm font-mono tabular-nums font-bold mr-2 ${
                      rule.type === 'INCOME' ? 'text-[#12B880]' : 'text-[#09090A] dark:text-[#FAFAFC]'
                    }`}
                  >
                    {rule.type === 'INCOME' ? '+' : '-'}
                    {formatMoney(rule.amount, acc?.currency ?? data.settings.currency, {
                      showDecimals: data.features.showDecimalNumber,
                      hideBalance: data.settings.hideBalance,
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => payPlannedRule(rule.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-[#12B880] text-white hover:bg-[#0C7A56]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {rule.type === 'INCOME' ? (isDe ? 'Erhalten' : 'Get') : isDe ? 'Bezahlen' : 'Pay'}
                  </button>
                  <button
                    type="button"
                    onClick={() => skipPlannedRule(rule.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]"
                  >
                    <FastForward className="w-3.5 h-3.5" />
                    {isDe ? 'Überspringen' : 'Skip'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(rule)}
                    aria-label={isDe ? 'Regel bearbeiten' : 'Edit rule'}
                    className="p-1.5 rounded-md text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#232327]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? isDe
              ? 'Geplante Zahlung bearbeiten'
              : 'Edit Planned Payment'
            : isDe
            ? 'Neue geplante Zahlung'
            : 'New Planned Payment'
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F]">
            {(['EXPENSE', 'INCOME'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  type === t ? (t === 'INCOME' ? 'bg-[#12B880] text-white' : 'bg-[#F53D3D] text-white') : 'text-[#74747A]'
                }`}
              >
                {t === 'INCOME' ? (isDe ? 'Einnahme' : 'Income') : isDe ? 'Ausgabe' : 'Expense'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe ? 'Bezeichnung' : 'Title'}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={isDe ? 'z.B. Internet / Miete' : 'e.g. Internet Bill'}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe ? 'Betrag' : 'Amount'}
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe ? 'Konto' : 'Account'}
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
              >
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe ? 'Kategorie' : 'Category'}
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
              >
                <option value="">{isDe ? 'Ohne Kategorie' : 'Uncategorized'}</option>
                {data.categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe ? 'Start- / Fälligkeitsdatum' : 'Start / Due Date'}
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-sm pb-2 cursor-pointer">
              <input type="checkbox" checked={oneTime} onChange={(e) => setOneTime(e.target.checked)} className="accent-[#5C3DF5] w-4 h-4" />
              <span>{isDe ? 'Einmalige Zahlung' : 'One-time payment'}</span>
            </label>
          </div>

          {!oneTime && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                  {isDe ? 'Alle … wiederholen' : 'Repeat Every'}
                </label>
                <input
                  type="number"
                  min="1"
                  value={intervalN}
                  onChange={(e) => setIntervalN(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                  {isDe ? 'Intervall' : 'Interval'}
                </label>
                <select
                  value={intervalType}
                  onChange={(e) => setIntervalType(e.target.value as IntervalType)}
                  className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
                >
                  <option value="DAY">{isDe ? 'Tag(e)' : 'Day(s)'}</option>
                  <option value="WEEK">{isDe ? 'Woche(n)' : 'Week(s)'}</option>
                  <option value="MONTH">{isDe ? 'Monat(e)' : 'Month(s)'}</option>
                  <option value="YEAR">{isDe ? 'Jahr(e)' : 'Year(s)'}</option>
                </select>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-3 border-t border-[#EBEBF0] dark:border-[#2A2A2E]">
            {editing ? (
              <button
                type="button"
                onClick={() => {
                  deletePlannedRule(editing.id);
                  setModalOpen(false);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F53D3D] hover:bg-[#F53D3D]/10 px-3 py-2 rounded-lg"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {isDe ? 'Löschen' : 'Delete'}
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg text-xs font-semibold text-[#74747A]">
                {isDe ? 'Abbrechen' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC]">
                {editing ? (isDe ? 'Änderungen speichern' : 'Save Changes') : isDe ? 'Regel speichern' : 'Save Rule'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
};
