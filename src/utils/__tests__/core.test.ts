import { describe, expect, it } from 'vitest';
import { createSeedData } from '../../data/seed';
import { computeBudgetSpent, computeCashflowForecast, evaluateMathExpression } from '../math';
import { importTransactionsFromCsv } from '../csv';
import { decryptVault, encryptVault } from '../crypto';
import { computeSyncDiffSummary, mergeWalletData } from '../webdav';
import { hashPin, verifyPin } from '../pin';
import { detectSubscriptions } from '../subscriptions';

describe('Ivy Libre Core Finance & Security Logic', () => {
  it('computes safe-to-spend forecast subtracting saving goals and pending bills', () => {
    const seed = createSeedData();
    const mockAcc = { id: 'acc-1', name: 'Checking', currency: 'USD', color: '#5C3DF5', icon: 'landmark', includeInBalance: true, orderNum: 0 };
    const forecast = computeCashflowForecast({
      accounts: [mockAcc],
      transactions: [],
      savingGoals: [{ savedAmount: 2000 }],
      plannedRules: [
        {
          id: 'r1',
          startDate: new Date().toISOString(),
          intervalN: 1,
          intervalType: 'MONTH',
          oneTime: true,
          type: 'EXPENSE',
          accountId: 'acc-1',
          amount: 500,
          title: 'Rent',
        },
      ],
      baseCurrency: 'USD',
      exchangeRates: seed.exchangeRates,
      startDayOfMonth: 1,
    });

    expect(forecast.reservedInGoals).toBe(2000);
    expect(forecast.pendingPlannedExpenses).toBe(500);
    expect(forecast.safeToSpendNoIncome).toBeCloseTo(forecast.totalBalance - 2500, 1);
    expect(forecast.dailyBudget).toBeGreaterThanOrEqual(0);
  });

  it('attributes split transactions accurately to each budgeted category', () => {
    const seed = createSeedData();
    const mockAcc = { id: 'acc-1', name: 'Checking', currency: 'USD', color: '#5C3DF5', icon: 'landmark', includeInBalance: true, orderNum: 0 };
    const foodCat = seed.categories[0].id;
    const shopCat = seed.categories[3].id;
    const splitTx = {
      id: 'split-1',
      type: 'EXPENSE' as const,
      accountId: 'acc-1',
      amount: 100,
      dateTime: new Date().toISOString(),
      splits: [
        { id: 's1', categoryId: foodCat, amount: 70 },
        { id: 's2', categoryId: shopCat, amount: 30 },
      ],
    };

    const foodSpent = computeBudgetSpent(
      { id: 'b1', name: 'Food', amount: 300, categoryIds: [foodCat], accountIds: [], orderId: 0 },
      [splitTx],
      [mockAcc],
      'USD',
      seed.exchangeRates
    );
    const shopSpent = computeBudgetSpent(
      { id: 'b2', name: 'Shopping', amount: 300, categoryIds: [shopCat], accountIds: [], orderId: 1 },
      [splitTx],
      [mockAcc],
      'USD',
      seed.exchangeRates
    );

    expect(foodSpent).toBe(70);
    expect(shopSpent).toBe(30);
  });

  it('parses German DKB/ING CSV presets, applies auto-rules, and skips duplicates', () => {
    const seed = createSeedData();
    const mockAcc = { id: 'acc-1', name: 'Checking', currency: 'EUR', color: '#5C3DF5', icon: 'landmark', includeInBalance: true, orderNum: 0 };
    const ingCsv = [
      'Umsatzanzeige;Konto',
      'Buchung;Wertstellungsdatum;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung',
      '15.05.2025;15.05.2025;REWE Markt GmbH;Lastschrift;Wocheneinkauf;1500,00;EUR;-64,85;EUR',
      '16.05.2025;16.05.2025;Arbeitgeber GmbH;Gutschrift;Gehalt Mai;4500,00;EUR;3000,00;EUR',
    ].join('\n');

    const firstPass = importTransactionsFromCsv(ingCsv, [mockAcc], seed.categories, 'EUR', {
      preset: 'auto',
      targetAccountId: 'acc-1',
      skipDuplicates: true,
      existingTransactions: [],
      rules: seed.categoryRules,
    });

    expect(firstPass.detectedPreset).toBe('ing');
    expect(firstPass.transactions).toHaveLength(2);
    expect(firstPass.autoCategorizedCount).toBe(2);

    const secondPass = importTransactionsFromCsv(ingCsv, [mockAcc], seed.categories, 'EUR', {
      preset: 'ing',
      targetAccountId: 'acc-1',
      skipDuplicates: true,
      existingTransactions: firstPass.transactions,
      rules: seed.categoryRules,
    });

    expect(secondPass.transactions).toHaveLength(0);
    expect(secondPass.duplicateCount).toBe(2);
  });

  it('parses Austrian Erste Bank George and Swiss PostFinance CSV formats with auto-categorization', () => {
    const seed = createSeedData();
    const mockAcc = { id: 'acc-1', name: 'Checking', currency: 'EUR', color: '#5C3DF5', icon: 'landmark', includeInBalance: true, orderNum: 0 };
    const georgeCsv = [
      'Buchungsdatum;Partnername;Partner-IBAN;Buchungstext;Betrag;Währung',
      '20.05.2025;BILLA Dankt;AT12345;Wocheneinkauf Filiale Wien;-42,90;EUR',
      '21.05.2025;ÖBB Ticketautomat;;Zugfahrt Salzburg;-35,00;EUR',
    ].join('\n');

    const atResult = importTransactionsFromCsv(georgeCsv, [mockAcc], seed.categories, 'EUR', {
      preset: 'auto',
      targetAccountId: 'acc-1',
      rules: seed.categoryRules,
    });

    expect(atResult.detectedPreset).toBe('erste_bank');
    expect(atResult.transactions).toHaveLength(2);
    expect(atResult.autoCategorizedCount).toBe(2); // BILLA -> Food, ÖBB -> Transport
    expect(atResult.transactions[0].amount).toBeCloseTo(42.90, 2);

    const swissCsv = [
      'Buchungsdatum;Avisierungstext;Gutschrift in CHF;Lastschrift in CHF;Saldo in CHF',
      '22.05.2025;Migros Supermarkt;;89.50;3450.00',
      '23.05.2025;Salär Mai 2025;4\'850.00;;8300.00',
    ].join('\n');

    const chResult = importTransactionsFromCsv(swissCsv, [mockAcc], seed.categories, 'CHF', {
      preset: 'auto',
      targetAccountId: 'acc-1',
      rules: seed.categoryRules,
    });

    expect(chResult.detectedPreset).toBe('postfinance_ch');
    expect(chResult.transactions).toHaveLength(2);
    expect(chResult.transactions[0].type).toBe('EXPENSE');
    expect(chResult.transactions[0].amount).toBe(89.50);
    expect(chResult.transactions[1].type).toBe('INCOME');
    expect(chResult.transactions[1].amount).toBe(4850.00);
    expect(chResult.autoCategorizedCount).toBe(2); // Migros -> Food, Salär -> Salary
  });

  it('encrypts and decrypts wallet vaults with AES-256-GCM and rejects wrong passphrase', async () => {
    const seed = createSeedData();
    const cipher = await encryptVault(seed, 'super-secret-passphrase');
    const decrypted = await decryptVault(cipher, 'super-secret-passphrase');

    expect(decrypted.data.accounts.length).toBe(seed.accounts.length);
    await expect(decryptVault(cipher, 'wrong-password')).rejects.toThrow();
  });

  it('computes remote sync diff summary and merges without losing unique records', () => {
    const local = createSeedData();
    const remote = createSeedData();
    const mockAcc = { id: 'acc-1', name: 'Checking', currency: 'USD', color: '#5C3DF5', icon: 'landmark', includeInBalance: true, orderNum: 0 };
    local.accounts = [mockAcc];
    remote.accounts = [mockAcc];
    remote.transactions = [
      ...remote.transactions,
      {
        id: 'remote-only-tx',
        type: 'EXPENSE',
        accountId: 'acc-1',
        amount: 19.99,
        title: 'Remote Coffee',
        dateTime: new Date().toISOString(),
      },
    ];

    const diff = computeSyncDiffSummary(local, remote);
    expect(diff.newTransactions).toBe(1);

    const merged = mergeWalletData(local, remote);
    expect(merged.transactions.some((t) => t.id === 'remote-only-tx')).toBe(true);
  });

  it('evaluates arithmetic expressions safely', () => {
    expect(evaluateMathExpression('45 + 12.5 * 2')).toBe(70);
    expect(evaluateMathExpression('100 / 0')).toBeNull();
  });

  it('hashes and verifies local PINs using salted SHA-256', async () => {
    const { hash, salt } = await hashPin('2580');
    expect(hash).toHaveLength(64);
    expect(salt).toHaveLength(32);
    expect(await verifyPin('2580', hash, salt)).toBe(true);
    expect(await verifyPin('9999', hash, salt)).toBe(false);
  });

  it('detects recurring subscriptions, calculates annual burn, and flags price hikes', () => {
    const seed = createSeedData();
    const mockAcc = { id: 'acc-1', name: 'Checking', currency: 'USD', color: '#5C3DF5', icon: 'landmark', includeInBalance: true, orderNum: 0 };
    const summary = detectSubscriptions({
      transactions: [
        {
          id: 'sub-1',
          type: 'EXPENSE',
          accountId: 'acc-1',
          amount: 12.99,
          title: 'Netflix',
          dateTime: '2025-01-10T10:00:00.000Z',
        },
        {
          id: 'sub-2',
          type: 'EXPENSE',
          accountId: 'acc-1',
          amount: 15.99,
          title: 'Netflix',
          dateTime: '2025-02-10T10:00:00.000Z',
        },
        {
          id: 'sub-3',
          type: 'EXPENSE',
          accountId: 'acc-1',
          amount: 10.99,
          title: 'Spotify',
          dateTime: '2025-02-15T10:00:00.000Z',
        },
      ],
      plannedRules: [],
      accounts: [mockAcc],
      baseCurrency: 'USD',
      exchangeRates: seed.exchangeRates,
    });

    const netflix = summary.items.find((i) => i.title === 'Netflix');
    expect(netflix).toBeDefined();
    expect(netflix?.cadence).toBe('MONTH');
    expect(netflix?.priceChangePct).toBe(23);
    expect(summary.priceHikeCount).toBe(1);
    expect(summary.monthlyTotal).toBeCloseTo(26.98, 2);
    expect(summary.annualTotal).toBeCloseTo(323.76, 2);
  });
});
