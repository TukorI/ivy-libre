import { describe, expect, it } from 'vitest';
import { createDemoData, createSeedData } from '../../data/seed';
import {
  advanceDate,
  computeBudgetSpent,
  computeBudgetWithRollover,
  computeCashflowForecast,
  computeCashflowTimeline,
  detectSpendingAnomalies,
  evaluateMathExpression,
  getPlannedStatus,
} from '../math';
import { importTransactionsFromCsv } from '../csv';
import { decryptVault, encryptVault } from '../crypto';
import { computeSyncDiffSummary, mergeWalletData } from '../webdav';
import { hashPin, verifyPin } from '../pin';
import { detectSubscriptions } from '../subscriptions';
import { parseQuickAddInput } from '../quickAdd';
import { parseEpcQrPayload, parseSwissQrPayload } from '../receiptParser';
import { buildFinancialReportHtml } from '../pdf';

describe('Ivy Libre Core Finance & Security Logic', () => {
  it('computes safe-to-spend forecast subtracting saving goals (multi-currency) and pending bills', () => {
    const seed = createSeedData();
    const mockAcc = {
      id: 'acc-1',
      name: 'Checking',
      currency: 'USD',
      color: '#5C3DF5',
      icon: 'landmark',
      includeInBalance: true,
      orderNum: 0,
    };
    const chfAcc = {
      id: 'acc-chf',
      name: 'CHF Pot',
      currency: 'CHF',
      color: '#12B880',
      icon: 'piggy-bank',
      includeInBalance: true,
      orderNum: 1,
    };
    const forecast = computeCashflowForecast({
      accounts: [mockAcc, chfAcc],
      transactions: [],
      savingGoals: [{ savedAmount: 1000, accountId: 'acc-1' }, { savedAmount: 500, accountId: 'acc-chf' }],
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

    expect(forecast.reservedInGoals).toBeGreaterThan(1500); // CHF converted to USD > 1:1
    expect(forecast.pendingPlannedExpenses).toBe(500);
    expect(forecast.safeToSpendNoIncome).toBeCloseTo(forecast.totalBalance - forecast.reservedInGoals - 500, 1);
    expect(forecast.dailyBudget).toBeGreaterThanOrEqual(0);
  });

  it('attributes split transactions accurately to each budgeted category', () => {
    const seed = createSeedData();
    const mockAcc = {
      id: 'acc-1',
      name: 'Checking',
      currency: 'USD',
      color: '#5C3DF5',
      icon: 'landmark',
      includeInBalance: true,
      orderNum: 0,
    };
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

  it('clamps month-end dates properly in advanceDate and treats today due dates as upcoming', () => {
    const jan31 = new Date(2025, 0, 31, 9, 0, 0).toISOString();
    const nextMonth = new Date(advanceDate(jan31, 1, 'MONTH'));
    expect(nextMonth.getFullYear()).toBe(2025);
    expect(nextMonth.getMonth()).toBe(1); // February (not March!)
    expect(nextMonth.getDate()).toBe(28);

    const leapJan31 = new Date(2024, 0, 31, 9, 0, 0).toISOString();
    const leapFeb = new Date(advanceDate(leapJan31, 1, 'MONTH'));
    expect(leapFeb.getMonth()).toBe(1);
    expect(leapFeb.getDate()).toBe(29);

    const now = new Date();
    const earlierToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 5, 0).toISOString();
    expect(
      getPlannedStatus({
        id: 'due-today',
        startDate: earlierToday,
        intervalN: 1,
        intervalType: 'MONTH',
        oneTime: false,
        type: 'EXPENSE',
        accountId: 'acc-1',
        amount: 20,
      })
    ).toBe('upcoming');
  });

  it('parses German DKB/ING CSV presets, applies auto-rules, and skips duplicates', () => {
    const seed = createSeedData();
    const mockAcc = {
      id: 'acc-1',
      name: 'Checking',
      currency: 'EUR',
      color: '#5C3DF5',
      icon: 'landmark',
      includeInBalance: true,
      orderNum: 0,
    };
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

  it('parses Austrian Erste Bank George CSV without creating fake accounts from Partner-IBAN', () => {
    const seed = createSeedData();
    const mockAcc = {
      id: 'acc-1',
      name: 'Checking',
      currency: 'EUR',
      color: '#5C3DF5',
      icon: 'landmark',
      includeInBalance: true,
      orderNum: 0,
    };
    const georgeCsv = [
      'Buchungsdatum;Partnername;Partner-IBAN;Buchungstext;Betrag;Währung',
      '20.05.2025;BILLA Dankt;AT611904300234573201;Wocheneinkauf Filiale Wien;-42,90;EUR',
      '21.05.2025;ÖBB Ticketautomat;AT483200000012345864;Zugfahrt Salzburg;-35,00;EUR',
    ].join('\n');

    const atResult = importTransactionsFromCsv(georgeCsv, [mockAcc], seed.categories, 'EUR', {
      preset: 'auto',
      targetAccountId: 'acc-1',
      rules: seed.categoryRules,
    });

    expect(atResult.detectedPreset).toBe('erste_bank');
    expect(atResult.transactions).toHaveLength(2);
    expect(atResult.newAccounts).toHaveLength(0); // Partner-IBAN must NEVER spawn fake accounts!
    expect(atResult.transactions.every((t) => t.accountId === 'acc-1')).toBe(true);
    expect(atResult.autoCategorizedCount).toBe(2);
    expect(atResult.transactions[0].amount).toBeCloseTo(42.9, 2);

    const swissCsv = [
      'Buchungsdatum;Avisierungstext;Gutschrift in CHF;Lastschrift in CHF;Saldo in CHF',
      '22.05.2025;Migros Supermarkt;;89.50;3450.00',
      "23.05.2025;Salär Mai 2025;4'850.00;;8300.00",
    ].join('\n');

    const chResult = importTransactionsFromCsv(swissCsv, [mockAcc], seed.categories, 'CHF', {
      preset: 'auto',
      targetAccountId: 'acc-1',
      rules: seed.categoryRules,
    });

    expect(chResult.detectedPreset).toBe('postfinance_ch');
    expect(chResult.transactions).toHaveLength(2);
    expect(chResult.transactions[0].type).toBe('EXPENSE');
    expect(chResult.transactions[0].amount).toBe(89.5);
    expect(chResult.transactions[1].type).toBe('INCOME');
    expect(chResult.transactions[1].amount).toBe(4850.0);
    expect(chResult.autoCategorizedCount).toBe(2);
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
    const mockAcc = {
      id: 'acc-1',
      name: 'Checking',
      currency: 'USD',
      color: '#5C3DF5',
      icon: 'landmark',
      includeInBalance: true,
      orderNum: 0,
    };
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

  it('hashes and verifies local PINs using PBKDF2-HMAC-SHA256 and supports legacy SHA-256 fallback', async () => {
    const { hash, salt, algorithm } = await hashPin('2580');
    expect(algorithm).toBe('pbkdf2-sha256');
    expect(hash).toHaveLength(64);
    expect(salt).toHaveLength(32);
    expect(await verifyPin('2580', hash, salt, algorithm)).toBe(true);
    expect(await verifyPin('9999', hash, salt, algorithm)).toBe(false);

    // Verify legacy SHA-256 PIN format still unlocks seamlessly
    const legacySalt = '0123456789abcdef0123456789abcdef';
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(`ivy-libre-pin-v1:${legacySalt}:1357`)
    );
    const legacyHash = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    expect(await verifyPin('1357', legacyHash, legacySalt)).toBe(true);
    expect(await verifyPin('0000', legacyHash, legacySalt)).toBe(false);
  });

  it('parses natural-language Quick-Add input for expenses, income, math, tags, and transfers', () => {
    const demo = createDemoData();

    const exp = parseQuickAddInput('14,90 REWE #essen #wocheneinkauf', demo.accounts, demo.categories, demo.categoryRules);
    expect(exp).not.toBeNull();
    expect(exp?.type).toBe('EXPENSE');
    expect(exp?.amount).toBeCloseTo(14.9, 2);
    expect(exp?.title).toBe('REWE');
    expect(exp?.tags).toEqual(['essen', 'wocheneinkauf']);
    expect(exp?.categoryId).toBe('cat-food');

    const inc = parseQuickAddInput('+2800 Gehalt', demo.accounts, demo.categories, demo.categoryRules);
    expect(inc?.type).toBe('INCOME');
    expect(inc?.amount).toBe(2800);

    const trf = parseQuickAddInput('500 Girokonto -> Tagesgeld Rücklage', demo.accounts, demo.categories, demo.categoryRules);
    expect(trf?.type).toBe('TRANSFER');
    expect(trf?.amount).toBe(500);
    expect(trf?.accountId).toBe('demo-acc-giro');
    expect(trf?.toAccountId).toBe('demo-acc-spar');
  });

  it('parses EPC-QR (GiroCode DE/AT) and Swiss QR-Bill (SPC) payloads offline', () => {
    const epc = [
      'BCD',
      '002',
      '1',
      'SCT',
      'COBADEFFXXX',
      'Stadtwerke München',
      'DE89370400440532013000',
      'EUR124.50',
      '',
      '',
      'Stromabschlag Mai',
    ].join('\n');
    const parsedEpc = parseEpcQrPayload(epc);
    expect(parsedEpc).not.toBeNull();
    expect(parsedEpc?.source).toBe('epc-qr');
    expect(parsedEpc?.amount).toBe(124.5);
    expect(parsedEpc?.currency).toBe('EUR');
    expect(parsedEpc?.title).toBe('Stadtwerke München');

    const spcLines = new Array(32).fill('');
    spcLines[0] = 'SPC';
    spcLines[1] = '0200';
    spcLines[2] = '1';
    spcLines[3] = 'CH4431999123000889012';
    spcLines[5] = 'Swisscom AG';
    spcLines[18] = '69.90';
    spcLines[19] = 'CHF';
    spcLines[28] = 'Mobilfunk Rechnung';
    const parsedSpc = parseSwissQrPayload(spcLines.join('\n'));
    expect(parsedSpc).not.toBeNull();
    expect(parsedSpc?.source).toBe('swiss-qr');
    expect(parsedSpc?.amount).toBe(69.9);
    expect(parsedSpc?.currency).toBe('CHF');
    expect(parsedSpc?.title).toBe('Swisscom AG');
  });

  it('calculates budget rollover, cashflow what-if simulation, and spending anomalies', () => {
    const seed = createSeedData();
    const acc = {
      id: 'acc-1',
      name: 'Giro',
      currency: 'EUR',
      color: '#5C3DF5',
      icon: 'landmark',
      includeInBalance: true,
      orderNum: 0,
    };
    const budget = {
      id: 'b-food',
      name: 'Food',
      amount: 400,
      categoryIds: ['cat-food'],
      accountIds: [],
      orderId: 0,
      rolloverEnabled: true,
      warnThresholdPct: 75,
    };

    const prevTx = {
      id: 'tx-prev',
      type: 'EXPENSE' as const,
      accountId: 'acc-1',
      categoryId: 'cat-food',
      amount: 250,
      title: 'REWE',
      dateTime: new Date(2025, 3, 12, 12, 0).toISOString(), // April 2025 -> 150 unused
    };
    const curTx = {
      id: 'tx-cur',
      type: 'EXPENSE' as const,
      accountId: 'acc-1',
      categoryId: 'cat-food',
      amount: 450,
      title: 'REWE',
      dateTime: new Date(2025, 4, 10, 12, 0).toISOString(), // May 2025
    };

    const rolloverSummary = computeBudgetWithRollover({
      budget,
      allTransactions: [prevTx, curTx],
      periodTransactions: [curTx],
      period: { year: 2025, month: 4, mode: 'month' },
      startDayOfMonth: 1,
      accounts: [acc],
      baseCurrency: 'EUR',
      exchangeRates: seed.exchangeRates,
    });
    expect(rolloverSummary.rolloverAdded).toBe(150);
    expect(rolloverSummary.effectiveLimit).toBe(550);
    expect(rolloverSummary.status).toBe('warning'); // 450/550 = 81.8% >= 75%

    // What-If Simulator
    const sim = computeCashflowTimeline({
      accounts: [acc],
      transactions: [
        { id: 'bal-1', type: 'INCOME', accountId: 'acc-1', amount: 1000, dateTime: new Date().toISOString() },
      ],
      savingGoals: [],
      plannedRules: [],
      baseCurrency: 'EUR',
      exchangeRates: seed.exchangeRates,
      days: 30,
      whatIfExpense: 1200,
      whatIfDayOffset: 5,
    });
    expect(sim.minBalance).toBe(1000);
    expect(sim.minSimulatedBalance).toBe(-200);

    // Anomaly guard detects duplicate charges within 48h
    const nowIso = new Date().toISOString();
    const tenHoursAgo = new Date(Date.now() - 10 * 3600 * 1000).toISOString();
    const anomalies = detectSpendingAnomalies({
      transactions: [
        { id: 'd1', type: 'EXPENSE', accountId: 'acc-1', amount: 29.99, title: 'BahnCard', dateTime: nowIso },
        { id: 'd2', type: 'EXPENSE', accountId: 'acc-1', amount: 29.99, title: 'BahnCard', dateTime: tenHoursAgo },
      ],
      accounts: [acc],
      categories: seed.categories,
      baseCurrency: 'EUR',
      exchangeRates: seed.exchangeRates,
    });
    expect(anomalies.some((a) => a.kind === 'duplicate')).toBe(true);
  });

  it('escapes untrusted transaction fields in printable HTML financial reports (XSS protection)', () => {
    const seed = createSeedData();
    const acc = {
      id: 'acc-1',
      name: '<script>alert(1)</script>',
      currency: 'EUR',
      color: '#5C3DF5',
      icon: 'landmark',
      includeInBalance: true,
      orderNum: 0,
    };
    const html = buildFinancialReportHtml(
      [
        {
          id: 'xss-1',
          type: 'EXPENSE',
          accountId: 'acc-1',
          amount: 12.5,
          title: '<img src=x onerror=alert(1)>',
          description: '<b>bold</b>',
          dateTime: new Date().toISOString(),
        },
      ],
      [acc],
      seed.categories,
      'EUR',
      '<script>evil()</script>',
      { exchangeRates: seed.exchangeRates, lang: 'de' }
    );

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('detects recurring subscriptions, calculates annual burn, and flags price hikes', () => {
    const seed = createSeedData();
    const mockAcc = {
      id: 'acc-1',
      name: 'Checking',
      currency: 'USD',
      color: '#5C3DF5',
      icon: 'landmark',
      includeInBalance: true,
      orderNum: 0,
    };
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
