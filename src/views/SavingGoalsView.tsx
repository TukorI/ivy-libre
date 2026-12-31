import React, { useMemo, useState } from 'react';
import { Minus, Pencil, Plus, Trash2 } from 'lucide-react';
import { ICON_CHOICES, IVY_PALETTE, type SavingGoal } from '../types';
import { useWallet } from '../store/useWalletStore';
import { computeSavingGoalMonthlyPlan, convertAmount } from '../utils/math';
import { formatMoney, formatShortDate } from '../utils/format';
import { Modal } from '../components/Modal';
import { IvyIcon } from '../components/IvyIcon';
import { useT } from '../i18n/translations';

export const SavingGoalsView: React.FC = () => {
  const { data, upsertSavingGoal, adjustSavingGoalAmount, deleteSavingGoal } = useWallet();
  const { lang } = useT();
  const isDe = lang === 'de';
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SavingGoal | null>(null);
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [savedAmount, setSavedAmount] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [accountId, setAccountId] = useState('');
  const [color, setColor] = useState(IVY_PALETTE[1].hex);
  const [icon, setIcon] = useState('piggy-bank');

  const [adjustGoal, setAdjustGoal] = useState<SavingGoal | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('');

  const totals = useMemo(() => {
    const saved = data.savingGoals.reduce((s, g) => {
      const acc = g.accountId ? data.accounts.find((a) => a.id === g.accountId) : undefined;
      return s + convertAmount(g.savedAmount, acc?.currency ?? data.settings.currency, data.settings.currency, data.exchangeRates);
    }, 0);
    const target = data.savingGoals.reduce((s, g) => {
      const acc = g.accountId ? data.accounts.find((a) => a.id === g.accountId) : undefined;
      return s + convertAmount(g.targetAmount, acc?.currency ?? data.settings.currency, data.settings.currency, data.exchangeRates);
    }, 0);
    return { saved, target };
  }, [data.savingGoals, data.accounts, data.settings.currency, data.exchangeRates]);

  const fmt = (val: number, curr = data.settings.currency) =>
    formatMoney(val, curr, {
      showDecimals: data.features.showDecimalNumber,
      hideBalance: data.settings.hideBalance,
      lang,
    });

  const openCreate = () => {
    setEditing(null);
    setName('');
    setTargetAmount('');
    setSavedAmount('0');
    setTargetDate('');
    setAccountId(data.accounts[0]?.id ?? '');
    setColor(IVY_PALETTE[2].hex);
    setIcon('piggy-bank');
    setModalOpen(true);
  };

  const openEdit = (g: SavingGoal) => {
    setEditing(g);
    setName(g.name);
    setTargetAmount(String(g.targetAmount));
    setSavedAmount(String(g.savedAmount));
    setTargetDate(g.targetDate ?? '');
    setAccountId(g.accountId ?? '');
    setColor(g.color);
    setIcon(g.icon);
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const tAmt = parseFloat(targetAmount);
    const sAmt = Math.max(0, parseFloat(savedAmount) || 0);
    if (!name.trim() || !Number.isFinite(tAmt) || tAmt <= 0) return;
    upsertSavingGoal({
      id: editing?.id,
      name: name.trim(),
      targetAmount: tAmt,
      savedAmount: sAmt,
      targetDate: targetDate || undefined,
      accountId: accountId || undefined,
      color,
      icon,
      orderNum: editing?.orderNum,
    });
    setModalOpen(false);
  };

  const handleAdjustSubmit = (sign: 1 | -1) => {
    if (!adjustGoal) return;
    const val = parseFloat(adjustDelta);
    if (!Number.isFinite(val) || val <= 0) return;
    adjustSavingGoalAmount(adjustGoal.id, sign * val);
    setAdjustGoal(null);
    setAdjustDelta('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">
            {isDe ? 'Spartöpfe & Sparziele' : 'Saving Goals'}
          </h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            {isDe ? 'Virtuelle Spartöpfe aus deinem Gesamtsaldo · ' : 'Virtual pots reserved from your total balance · '}
            <span className="font-mono tabular-nums font-semibold text-[#09090A] dark:text-[#FAFAFC]">
              {fmt(totals.saved)}
            </span>{' '}
            {isDe ? 'von' : 'of'} {fmt(totals.target)}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          {isDe ? 'Neues Sparziel' : 'New Saving Goal'}
        </button>
      </div>

      {data.savingGoals.length === 0 ? (
        <div className="py-16 px-4 text-center rounded-xl border border-dashed border-[#CBCBD6] dark:border-[#303033]">
          <p className="text-sm font-semibold text-[#09090A] dark:text-[#FAFAFC]">
            {isDe ? 'Noch keine Sparziele' : 'No saving goals yet'}
          </p>
          <p className="mt-1 text-xs text-[#74747A]">
            {isDe
              ? 'Lege virtuelle Töpfe für Notgroschen, Urlaub oder Jahresrechnungen an — sie werden automatisch von deinem Frei-verfügbar-Budget abgezogen.'
              : 'Reserve virtual pots for emergencies, vacations, or annual bills — automatically deducted from your Safe-to-Spend forecast.'}
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC]"
          >
            <Plus className="w-4 h-4" />
            {isDe ? 'Erstes Sparziel anlegen' : 'Create First Goal'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.savingGoals.map((goal) => {
            const plan = computeSavingGoalMonthlyPlan(goal.targetAmount, goal.savedAmount, goal.targetDate);
            const linkedAcc = goal.accountId ? data.accounts.find((a) => a.id === goal.accountId) : undefined;
            const completed = plan.remaining <= 0;

            return (
              <div
                key={goal.id}
                className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: goal.color }}
                      >
                        <IvyIcon name={goal.icon} className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC] truncate">{goal.name}</h2>
                        <p className="text-xs text-[#74747A] truncate">
                          {linkedAcc ? linkedAcc.name : isDe ? 'Alle Konten' : 'All accounts'}
                          {goal.targetDate ? ` · ${formatShortDate(goal.targetDate, lang)}` : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEdit(goal)}
                      aria-label={isDe ? `${goal.name} bearbeiten` : `Edit ${goal.name}`}
                      className="p-1.5 rounded-lg text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#232327]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="mt-4 flex items-baseline justify-between gap-2">
                    <span className="text-xl font-extrabold font-mono tabular-nums text-[#09090A] dark:text-[#FAFAFC]">
                      {fmt(goal.savedAmount, linkedAcc?.currency)}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-[#74747A]">
                      {isDe ? 'von' : 'of'} {fmt(goal.targetAmount, linkedAcc?.currency)}
                    </span>
                  </div>

                  <div className="mt-2.5 h-2 w-full rounded-full bg-[#EBEBF0] dark:bg-[#242428] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${plan.progress}%`, backgroundColor: completed ? '#12B880' : goal.color }}
                    />
                  </div>

                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#74747A] font-mono tabular-nums">
                    <span>
                      {plan.progress.toFixed(0)}% {isDe ? 'erreicht' : 'funded'}
                    </span>
                    <span>
                      {completed
                        ? isDe
                          ? 'Ziel erreicht'
                          : 'Goal reached'
                        : `${fmt(plan.remaining, linkedAcc?.currency)} ${isDe ? 'offen' : 'left'}`}
                    </span>
                  </div>

                  {plan.monthlyRecommended !== null && !completed && (
                    <p className="mt-2 text-xs text-[#74747A]">
                      {isDe ? 'Empfohlene Rate: ' : 'Suggested pace: '}
                      <span className="font-mono tabular-nums font-semibold text-[#09090A] dark:text-[#FAFAFC]">
                        {fmt(plan.monthlyRecommended, linkedAcc?.currency)}/{isDe ? 'Monat' : 'mo'}
                      </span>{' '}
                      ({plan.monthsLeft} {isDe ? 'Mon.' : 'mo'})
                    </p>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-[#EBEBF0] dark:border-[#242428] flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => adjustSavingGoalAmount(goal.id, 50)}
                    className="flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold bg-[#12B880]/12 text-[#12B880] hover:bg-[#12B880]/20 transition-colors"
                  >
                    +50
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustSavingGoalAmount(goal.id, 100)}
                    className="flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold bg-[#12B880]/12 text-[#12B880] hover:bg-[#12B880]/20 transition-colors"
                  >
                    +100
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustGoal(goal);
                      setAdjustDelta('');
                    }}
                    className="py-1.5 px-3 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
                  >
                    {isDe ? 'Anpassen' : 'Adjust'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create/Edit Goal Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? isDe
              ? 'Sparziel bearbeiten'
              : 'Edit Saving Goal'
            : isDe
            ? 'Neues Sparziel'
            : 'New Saving Goal'
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              {isDe ? 'Name des Sparziels' : 'Goal Name'}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isDe ? 'z. B. Notgroschen' : 'e.g. Emergency Reserve'}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe ? 'Zielbetrag' : 'Target Amount'} (
                {(accountId ? data.accounts.find((a) => a.id === accountId)?.currency : undefined) ?? data.settings.currency})
              </label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                placeholder="5000.00"
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe ? 'Bereits gespart' : 'Allocated So Far'} (
                {(accountId ? data.accounts.find((a) => a.id === accountId)?.currency : undefined) ?? data.settings.currency})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={savedAmount}
                onChange={(e) => setSavedAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe ? 'Zieldatum (optional)' : 'Target Date (optional)'}
              </label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe ? 'Konto-Verknüpfung (optional)' : 'Account Link (optional)'}
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
              >
                <option value="">{isDe ? 'Alle Konten' : 'All accounts'}</option>
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">{isDe ? 'Farbe' : 'Color'}</label>
            <div className="flex flex-wrap gap-2">
              {IVY_PALETTE.map((p) => (
                <button
                  key={p.hex}
                  type="button"
                  onClick={() => setColor(p.hex)}
                  aria-label={p.name}
                  className={`w-7 h-7 rounded-lg ${color === p.hex ? 'ring-2 ring-offset-2 ring-[#5C3DF5] dark:ring-offset-[#141416]' : ''}`}
                  style={{ backgroundColor: p.hex }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">{isDe ? 'Symbol' : 'Icon'}</label>
            <div className="grid grid-cols-7 gap-1.5">
              {ICON_CHOICES.slice(0, 14).map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setIcon(ic)}
                  className={`h-9 rounded-lg flex items-center justify-center border ${
                    icon === ic
                      ? 'border-[#5C3DF5] bg-[#5C3DF5]/12 text-[#5C3DF5]'
                      : 'border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A]'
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
                  deleteSavingGoal(editing.id);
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
                {editing ? (isDe ? 'Ziel speichern' : 'Save Goal') : isDe ? 'Ziel anlegen' : 'Create Goal'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Adjust Pot Modal */}
      <Modal
        open={Boolean(adjustGoal)}
        onClose={() => setAdjustGoal(null)}
        title={
          adjustGoal
            ? isDe
              ? `„${adjustGoal.name}“ anpassen`
              : `Adjust "${adjustGoal.name}"`
            : isDe
            ? 'Sparziel anpassen'
            : 'Adjust Goal'
        }
        maxWidth="max-w-sm"
      >
        {adjustGoal && (() => {
          const adjustAcc = adjustGoal.accountId ? data.accounts.find((a) => a.id === adjustGoal.accountId) : undefined;
          return (
            <div className="space-y-4">
              <p className="text-xs text-[#74747A]">
                {isDe ? 'Aktuell gespart:' : 'Current saved:'}{' '}
                <strong className="font-mono text-[#09090A] dark:text-[#FAFAFC]">
                  {fmt(adjustGoal.savedAmount, adjustAcc?.currency)}
                </strong>
              </p>
              <input
                type="number"
                min="0.01"
                step="0.01"
                autoFocus
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
                placeholder={isDe ? 'Betrag (z. B. 250)' : 'Amount (e.g. 250)'}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tabular-nums"
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleAdjustSubmit(-1)}
                  className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] text-[#F53D3D] hover:bg-[#F53D3D]/10"
                >
                  <Minus className="w-3.5 h-3.5" />
                  {isDe ? 'Entnehmen' : 'Withdraw'}
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustSubmit(1)}
                  className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold bg-[#12B880] text-white hover:bg-[#0C7A56]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {isDe ? 'Einzahlen' : 'Deposit'}
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
};
