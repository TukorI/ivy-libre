import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { IVY_PALETTE, type Loan, type LoanRecordType, type LoanType } from '../types';
import { useWallet } from '../store/useWalletStore';
import { computeLoanTotals, convertAmount } from '../utils/math';
import { formatMoney, formatShortDate } from '../utils/format';
import { Modal } from '../components/Modal';

export const LoansView: React.FC = () => {
  const { data, upsertLoan, deleteLoan, addLoanRecord, deleteLoanRecord } = useWallet();
  const [tab, setTab] = useState<'ALL' | LoanType>('ALL');
  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [selectedLoan, setSelectedLoan] = useState<Loan | null>(null);

  // Loan form
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<LoanType>('LEND');
  const [note, setNote] = useState('');
  const [accountId, setAccountId] = useState(data.accounts[0]?.id ?? '');

  // Record form
  const [recAmount, setRecAmount] = useState('');
  const [recType, setRecType] = useState<LoanRecordType>('DECREASE');
  const [recInterest, setRecInterest] = useState(false);
  const [recNote, setRecNote] = useState('');
  const [createLinkedTrn, setCreateLinkedTrn] = useState(true);

  const visibleLoans = data.loans.filter((l) => tab === 'ALL' || l.type === tab);

  const totalLentRemaining = data.loans
    .filter((l) => l.type === 'LEND')
    .reduce((sum, l) => {
      const rem = computeLoanTotals(l, data.loanRecords).remaining;
      const acc = l.accountId ? data.accounts.find((a) => a.id === l.accountId) : undefined;
      return sum + convertAmount(rem, acc?.currency ?? data.settings.currency, data.settings.currency, data.exchangeRates);
    }, 0);
  const totalBorrowRemaining = data.loans
    .filter((l) => l.type === 'BORROW')
    .reduce((sum, l) => {
      const rem = computeLoanTotals(l, data.loanRecords).remaining;
      const acc = l.accountId ? data.accounts.find((a) => a.id === l.accountId) : undefined;
      return sum + convertAmount(rem, acc?.currency ?? data.settings.currency, data.settings.currency, data.exchangeRates);
    }, 0);

  const fmt = (val: number) =>
    formatMoney(val, data.settings.currency, {
      showDecimals: data.features.showDecimalNumber,
      hideBalance: data.settings.hideBalance,
    });

  const handleSaveLoan = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(amount);
    if (!name.trim() || !Number.isFinite(num) || num <= 0) return;
    upsertLoan({
      name: name.trim(),
      amount: num,
      type,
      color: type === 'LEND' ? '#12B880' : IVY_PALETTE[4].hex,
      icon: 'wallet',
      accountId: accountId || undefined,
      note: note.trim() || undefined,
      dateTime: new Date().toISOString(),
    });
    setName('');
    setAmount('');
    setNote('');
    setLoanModalOpen(false);
  };

  const handleAddRecord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoan) return;
    const num = parseFloat(recAmount);
    if (!Number.isFinite(num) || num <= 0) return;
    addLoanRecord(
      {
        loanId: selectedLoan.id,
        amount: num,
        loanRecordType: recType,
        interest: recInterest,
        note: recNote.trim() || undefined,
        accountId: selectedLoan.accountId ?? data.accounts[0]?.id,
        dateTime: new Date().toISOString(),
      },
      createLinkedTrn
    );
    setRecAmount('');
    setRecNote('');
    setRecInterest(false);
  };

  const activeLoan = selectedLoan ? data.loans.find((l) => l.id === selectedLoan.id) ?? null : null;
  const activeRecords = activeLoan
    ? data.loanRecords.filter((r) => r.loanId === activeLoan.id).sort((a, b) => b.dateTime.localeCompare(a.dateTime))
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">Loans</h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            Lent remaining{' '}
            <span className="font-mono tabular-nums font-semibold text-[#12B880]">{fmt(totalLentRemaining)}</span>
            {' · Borrowed remaining '}
            <span className="font-mono tabular-nums font-semibold text-[#F53D3D]">{fmt(totalBorrowRemaining)}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F] p-0.5 text-xs font-semibold">
            {([['ALL', 'All'], ['LEND', 'Lent'], ['BORROW', 'Borrowed']] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  tab === key ? 'bg-white dark:bg-[#2E2E33] text-[#09090A] dark:text-[#FAFAFC] shadow-xs' : 'text-[#74747A]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setLoanModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Loan
          </button>
        </div>
      </div>

      {visibleLoans.length === 0 ? (
        <div className="py-16 px-4 text-center rounded-xl border border-dashed border-[#CBCBD6] dark:border-[#303033]">
          <p className="text-sm font-semibold text-[#09090A] dark:text-[#FAFAFC]">No loans yet</p>
          <p className="mt-1 text-xs text-[#74747A]">Track money you’ve lent out or borrowed with installment history.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleLoans.map((loan) => {
            const totals = computeLoanTotals(loan, data.loanRecords);
            const isLend = loan.type === 'LEND';
            return (
              <button
                key={loan.id}
                type="button"
                onClick={() => setSelectedLoan(loan)}
                className="surface-card text-left rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 hover:border-[#5C3DF5]/60 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">{loan.name}</h2>
                    <p className="text-xs text-[#74747A] mt-0.5">
                      <span className={isLend ? 'text-[#12B880] font-semibold' : 'text-[#F53D3D] font-semibold'}>
                        {isLend ? 'Lent' : 'Borrowed'}
                      </span>
                      {loan.dateTime ? ` · ${formatShortDate(loan.dateTime)}` : ''}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[#74747A]">
                    {totals.progress.toFixed(0)}% paid
                  </span>
                </div>

                <div className="mt-4 flex items-baseline justify-between">
                  <span className="text-xl font-extrabold font-mono tabular-nums text-[#09090A] dark:text-[#FAFAFC]">
                    {fmt(totals.remaining)}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-[#74747A]">
                    of {fmt(totals.principal)}
                  </span>
                </div>

                <div className="mt-3 h-2 w-full rounded-full bg-[#EBEBF0] dark:bg-[#242428] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${totals.progress}%`, backgroundColor: isLend ? '#12B880' : '#F53D3D' }}
                  />
                </div>
                {loan.note && <p className="mt-2.5 text-xs text-[#74747A] truncate">{loan.note}</p>}
              </button>
            );
          })}
        </div>
      )}

      {/* Create Loan Modal */}
      <Modal open={loanModalOpen} onClose={() => setLoanModalOpen(false)} title="Add Loan">
        <form onSubmit={handleSaveLoan} className="space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F]">
            {(['LEND', 'BORROW'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  type === t
                    ? t === 'LEND'
                      ? 'bg-[#12B880] text-white'
                      : 'bg-[#F53D3D] text-white'
                    : 'text-[#74747A]'
                }`}
              >
                {t === 'LEND' ? 'I Lent Money' : 'I Borrowed Money'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Alex — Laptop"
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">Amount</label>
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

          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">Associated Account</label>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
            >
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">Note (optional)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Repayment schedule or details..."
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#EBEBF0] dark:border-[#2A2A2E]">
            <button type="button" onClick={() => setLoanModalOpen(false)} className="px-4 py-2 rounded-lg text-xs font-semibold text-[#74747A]">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC]">
              Save Loan
            </button>
          </div>
        </form>
      </Modal>

      {/* Loan Detail & Records Modal */}
      <Modal
        open={Boolean(activeLoan)}
        onClose={() => setSelectedLoan(null)}
        title={activeLoan ? `${activeLoan.name} (${activeLoan.type === 'LEND' ? 'Lent' : 'Borrowed'})` : 'Loan'}
      >
        {activeLoan && (() => {
          const totals = computeLoanTotals(activeLoan, data.loanRecords);
          return (
            <div className="space-y-5">
              <div className="grid grid-cols-3 gap-3 text-xs pb-4 border-b border-[#EBEBF0] dark:border-[#242428]">
                <div>
                  <p className="text-[#74747A]">Principal</p>
                  <p className="font-mono tabular-nums font-bold text-sm mt-0.5">{fmt(totals.principal)}</p>
                </div>
                <div>
                  <p className="text-[#74747A]">Paid</p>
                  <p className="font-mono tabular-nums font-bold text-sm text-[#12B880] mt-0.5">{fmt(totals.paid)}</p>
                </div>
                <div>
                  <p className="text-[#74747A]">Remaining</p>
                  <p className="font-mono tabular-nums font-bold text-sm mt-0.5">{fmt(totals.remaining)}</p>
                </div>
              </div>

              <form onSubmit={handleAddRecord} className="space-y-3 pb-4 border-b border-[#EBEBF0] dark:border-[#242428]">
                <p className="text-xs font-bold text-[#09090A] dark:text-[#FAFAFC]">Add Repayment / Adjustment</p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={recAmount}
                    onChange={(e) => setRecAmount(e.target.value)}
                    placeholder="Amount"
                    className="px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tabular-nums"
                  />
                  <select
                    value={recType}
                    onChange={(e) => setRecType(e.target.value as LoanRecordType)}
                    className="px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
                  >
                    <option value="DECREASE">Repayment (Decrease)</option>
                    <option value="INCREASE">Add More (Increase)</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={recNote}
                  onChange={(e) => setRecNote(e.target.value)}
                  placeholder="Note (optional)"
                  className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={recInterest} onChange={(e) => setRecInterest(e.target.checked)} className="accent-[#5C3DF5]" />
                      <span>Interest</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={createLinkedTrn} onChange={(e) => setCreateLinkedTrn(e.target.checked)} className="accent-[#5C3DF5]" />
                      <span>Log transaction</span>
                    </label>
                  </div>
                  <button type="submit" className="px-3 py-1.5 rounded-lg font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC]">
                    Add Record
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                <p className="text-xs font-bold text-[#09090A] dark:text-[#FAFAFC]">History ({activeRecords.length})</p>
                {activeRecords.length === 0 ? (
                  <p className="text-xs text-[#74747A]">No records yet.</p>
                ) : (
                  <div className="divide-y divide-[#EBEBF0] dark:divide-[#242428]">
                    {activeRecords.map((r) => (
                      <div key={r.id} className="flex items-center justify-between py-2 text-xs">
                        <div>
                          <p className="font-semibold text-[#09090A] dark:text-[#FAFAFC]">
                            {r.interest ? 'Interest' : r.loanRecordType === 'DECREASE' ? 'Repayment' : 'Top-up'}
                            {r.note ? ` · ${r.note}` : ''}
                          </p>
                          <p className="text-[#74747A]">{formatShortDate(r.dateTime)}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`font-mono tabular-nums font-bold ${r.loanRecordType === 'DECREASE' ? 'text-[#12B880]' : 'text-[#F53D3D]'}`}>
                            {r.loanRecordType === 'DECREASE' ? '-' : '+'}{fmt(r.amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => deleteLoanRecord(r.id)}
                            aria-label="Delete record"
                            className="p-1 text-[#74747A] hover:text-[#F53D3D]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-between pt-3 border-t border-[#EBEBF0] dark:border-[#242428]">
                <button
                  type="button"
                  onClick={() => {
                    deleteLoan(activeLoan.id);
                    setSelectedLoan(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F53D3D] hover:underline"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Loan
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedLoan(null)}
                  className="px-4 py-1.5 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E]"
                >
                  Close
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
};
