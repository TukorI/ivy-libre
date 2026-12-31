import { describe, expect, it } from 'vitest';
import { createDemoData, createSeedData } from '../../data/seed';
import {
  advanceDate,
  computeBalanceAdjustment,
  computeBudgetSpent,
  computeBudgetWithRollover,
  computeCashflowForecast,
  computeCashflowTimeline,
  computeLoanTotals,
  detectSpendingAnomalies,
  evaluateMathExpression,
  getInitialActivePeriod,
  getPlannedStatus,
} from '../math';
import { exportTransactionsToCsv, importTransactionsFromCsv, parseFlexibleAmount } from '../csv';
import { decryptVault, encryptVault, sanitizeWalletForPortableVault } from '../crypto';
import { computeSyncDiffSummary, isValidHttpUrl, joinWebDavUrl, mergeWalletData } from '../webdav';
import { hashPin, isAllowedReceiptMimeType, isSafeAttachmentDataUrl, sanitizeTransactionAttachments, verifyPin } from '../pin';
import { isSafeRegexPattern, matchCategoryRule } from '../rules';
import { detectSubscriptions } from '../subscriptions';
import { parseQuickAddInput } from '../quickAdd';
import { getOcrCacheStatus, parseEpcQrPayload, parseSwissQrPayload } from '../receiptParser';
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

  it('encrypts and decrypts wallet vaults with AES-256-GCM v2 AAD, rejects tampered metadata/KDF bounds, and strips device secrets', async () => {
    const seed = createSeedData();
    seed.settings.pinHash = 'deadbeef';
    seed.settings.pinSalt = 'cafebabe';
    seed.settings.webauthnCredentialId = 'cred-123';
    seed.settings.localEncryptionEnabled = true;

    const portable = sanitizeWalletForPortableVault(seed);
    expect(portable.settings.pinHash).toBeUndefined();
    expect(portable.settings.pinSalt).toBeUndefined();
    expect(portable.settings.webauthnCredentialId).toBeUndefined();
    expect(portable.settings.localEncryptionEnabled).toBeUndefined();

    const cipher = await encryptVault(portable, 'super-secret-passphrase');
    const decrypted = await decryptVault(cipher, 'super-secret-passphrase');

    expect(decrypted.data.accounts.length).toBe(seed.accounts.length);
    await expect(decryptVault(cipher, 'wrong-password')).rejects.toThrow();

    // Tampering with AAD-bound envelope metadata (updatedAt) must fail GCM authentication
    const env = JSON.parse(cipher);
    expect(env.v).toBe(2);
    const tamperedUpdatedAt = JSON.stringify({ ...env, updatedAt: '2099-01-01T00:00:00.000Z' });
    await expect(decryptVault(tamperedUpdatedAt, 'super-secret-passphrase')).rejects.toThrow();

    // KDF downgrade attack (iter < 100,000) must be rejected immediately
    const downgradedKdf = JSON.stringify({ ...env, iter: 1 });
    await expect(decryptVault(downgradedKdf, 'super-secret-passphrase')).rejects.toThrow();
  });

  it('computes remote sync diff summary and resolves collisions using newest updatedAt without losing unique records', () => {
    const local = createSeedData();
    const remote = createSeedData();
    local.updatedAt = '2025-05-01T10:00:00.000Z';
    remote.updatedAt = '2025-05-02T10:00:00.000Z';
    const mockAcc = {
      id: 'acc-1',
      name: 'Checking',
      currency: 'USD',
      color: '#5C3DF5',
      icon: 'landmark',
      includeInBalance: true,
      orderNum: 0,
    };
    local.accounts = [{ ...mockAcc, name: 'Old Local Name' }];
    remote.accounts = [{ ...mockAcc, name: 'Newer Remote Name' }];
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
    expect(merged.accounts.find((a) => a.id === 'acc-1')?.name).toBe('Newer Remote Name');
  });

  it('evaluates arithmetic expressions safely including thousands separators', () => {
    expect(evaluateMathExpression('45 + 12.5 * 2')).toBe(70);
    expect(evaluateMathExpression('1.250,50 + 49,50')).toBe(1300);
    expect(evaluateMathExpression("1'250.50 * 2")).toBe(2501);
    expect(evaluateMathExpression('1,250.25 + 0.75')).toBe(1251);
    expect(evaluateMathExpression('1.000.000 / 2')).toBe(500000);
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

  it('resolves initial active period for custom startDayOfMonth including January wrap-around', () => {
    // Payday on the 25th: Jan 10 belongs to the Dec cycle (month 11 of previous year)
    const janEarly = getInitialActivePeriod(25, new Date(2025, 0, 10, 12, 0));
    expect(janEarly).toEqual({ year: 2024, month: 11, mode: 'month' });

    // On or after the 25th: Jan 25 belongs to January cycle
    const janOnStart = getInitialActivePeriod(25, new Date(2025, 0, 25, 9, 0));
    expect(janOnStart).toEqual({ year: 2025, month: 0, mode: 'month' });
  });

  it('grants rollover after a 0-spend previous cycle when wallet has prior history and zeros dailyAllowance for past cycles', () => {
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
      id: 'b-travel',
      name: 'Reisen',
      amount: 300,
      categoryIds: ['cat-travel'],
      accountIds: [],
      orderId: 0,
      rolloverEnabled: true,
      warnThresholdPct: 80,
    };
    // Prior wallet activity in Feb (different category) proves the wallet existed during March (0 travel spend)
    const febTx = {
      id: 'tx-feb',
      type: 'EXPENSE' as const,
      accountId: 'acc-1',
      categoryId: 'cat-food',
      amount: 50,
      title: 'Bäcker',
      dateTime: new Date(2024, 1, 10, 12, 0).toISOString(),
    };
    const aprTx = {
      id: 'tx-apr',
      type: 'EXPENSE' as const,
      accountId: 'acc-1',
      categoryId: 'cat-travel',
      amount: 100,
      title: 'Bahn',
      dateTime: new Date(2024, 3, 5, 12, 0).toISOString(),
    };

    const summary = computeBudgetWithRollover({
      budget,
      allTransactions: [febTx, aprTx],
      periodTransactions: [aprTx],
      period: { year: 2024, month: 3, mode: 'month' }, // past cycle (April 2024)
      startDayOfMonth: 1,
      accounts: [acc],
      baseCurrency: 'EUR',
      exchangeRates: seed.exchangeRates,
    });

    expect(summary.rolloverAdded).toBe(300);
    expect(summary.effectiveLimit).toBe(600);
    expect(summary.dailyAllowance).toBe(0);
  });

  it('converts cross-currency loan payments accurately into loan currency', () => {
    const seed = createSeedData();
    const chfAcc = {
      id: 'acc-chf',
      name: 'CHF Konto',
      currency: 'CHF',
      color: '#12B880',
      icon: 'landmark',
      includeInBalance: true,
      orderNum: 0,
    };
    const eurAcc = {
      id: 'acc-eur',
      name: 'EUR Giro',
      currency: 'EUR',
      color: '#5C3DF5',
      icon: 'landmark',
      includeInBalance: true,
      orderNum: 1,
    };
    const loan = {
      id: 'loan-chf',
      name: 'Privatkredit CHF',
      amount: 1000,
      type: 'BORROW' as const,
      color: '#5C3DF5',
      icon: 'handshake',
      orderNum: 0,
      accountId: 'acc-chf',
    };
    const records = [
      {
        id: 'lr-1',
        loanId: 'loan-chf',
        amount: 100, // EUR payment toward CHF loan
        dateTime: new Date().toISOString(),
        loanRecordType: 'DECREASE' as const,
        interest: false,
        accountId: 'acc-eur',
      },
    ];
    const totals = computeLoanTotals(loan, records, [chfAcc, eurAcc], 'EUR', seed.exchangeRates);
    expect(totals.paid).toBeCloseTo(94.5, 1); // 100 EUR -> 94.5 CHF via seed EUR->CHF rate
    expect(totals.remaining).toBeCloseTo(905.5, 1);
  });

  it('excludes includeInBalance=false accounts from cashflow forecast and timeline and uses local dateKey', () => {
    const seed = createSeedData();
    const activeAcc = {
      id: 'acc-active',
      name: 'Giro',
      currency: 'EUR',
      color: '#5C3DF5',
      icon: 'landmark',
      includeInBalance: true,
      orderNum: 0,
    };
    const excludedAcc = {
      id: 'acc-excluded',
      name: 'Depot',
      currency: 'EUR',
      color: '#12B880',
      icon: 'landmark',
      includeInBalance: false,
      orderNum: 1,
    };
    const todayIso = new Date().toISOString();
    const forecast = computeCashflowForecast({
      accounts: [activeAcc, excludedAcc],
      transactions: [
        { id: 't1', type: 'INCOME', accountId: 'acc-active', amount: 1000, dateTime: todayIso },
        { id: 't2', type: 'INCOME', accountId: 'acc-excluded', amount: 5000, dateTime: todayIso },
      ],
      savingGoals: [
        { savedAmount: 200, accountId: 'acc-active' },
        { savedAmount: 900, accountId: 'acc-excluded' },
      ],
      plannedRules: [
        {
          id: 'p1',
          startDate: todayIso,
          intervalN: 1,
          intervalType: 'MONTH',
          oneTime: true,
          type: 'EXPENSE',
          accountId: 'acc-excluded',
          amount: 400,
          title: 'Depot Sparplan',
        },
      ],
      baseCurrency: 'EUR',
      exchangeRates: seed.exchangeRates,
      startDayOfMonth: 1,
    });

    expect(forecast.totalBalance).toBe(1000);
    expect(forecast.reservedInGoals).toBe(200);
    expect(forecast.pendingPlannedExpenses).toBe(0);
    expect(forecast.safeToSpendNoIncome).toBe(800);

    const timeline = computeCashflowTimeline({
      accounts: [activeAcc, excludedAcc],
      transactions: [
        { id: 't1', type: 'INCOME', accountId: 'acc-active', amount: 1000, dateTime: todayIso },
        { id: 't2', type: 'INCOME', accountId: 'acc-excluded', amount: 5000, dateTime: todayIso },
      ],
      savingGoals: [{ savedAmount: 200, accountId: 'acc-active' }],
      plannedRules: [],
      baseCurrency: 'EUR',
      exchangeRates: seed.exchangeRates,
      days: 3,
    });
    const now = new Date();
    const expectedTodayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    expect(timeline.points[0].dateKey).toBe(expectedTodayKey);
    expect(timeline.points[0].balance).toBe(1000);
  });

  it('parses Quick-Add German thousands separators and keyword-based income without leading plus', () => {
    const demo = createDemoData();

    const salary = parseQuickAddInput('2800 Gehalt', demo.accounts, demo.categories, demo.categoryRules);
    expect(salary).not.toBeNull();
    expect(salary?.type).toBe('INCOME');
    expect(salary?.amount).toBe(2800);

    const bigBuy = parseQuickAddInput('1.250,50 REWE #essen', demo.accounts, demo.categories, demo.categoryRules);
    expect(bigBuy).not.toBeNull();
    expect(bigBuy?.type).toBe('EXPENSE');
    expect(bigBuy?.amount).toBeCloseTo(1250.5, 2);
  });

  it('hardens CSV export against formula injection and parses multiline/CAMT/trailing-minus CSV rows', () => {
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

    const csvOut = exportTransactionsToCsv(
      [
        {
          id: 'csv-sec-1',
          type: 'EXPENSE',
          accountId: 'acc-1',
          amount: 42.5,
          title: '=SUM(A1:A5)',
          description: '+cmd|calc',
          dateTime: '2025-05-01T12:00:00.000Z',
        },
      ],
      [acc],
      seed.categories
    );
    expect(csvOut).toContain("'=SUM(A1:A5)");
    expect(csvOut).toContain("'+cmd|calc");

    expect(parseFlexibleAmount('45,00-')).toBeCloseTo(-45, 2);
    expect(parseFlexibleAmount('−12,50 €')).toBeCloseTo(-12.5, 2);

    const multilineCsv = [
      'Buchungstag;Begünstigter/Zahlungspflichtiger;Kontonummer/IBAN;Verwendungszweck;Betrag',
      '05.05.2025;REWE Filiale;DE89370400440532013000;"Einkauf\nObst & Gemüse";45,00-',
    ].join('\n');
    const parsed = importTransactionsFromCsv(multilineCsv, [acc], seed.categories, 'EUR', {
      preset: 'auto',
      targetAccountId: 'acc-1',
    });
    expect(parsed.transactions).toHaveLength(1);
    expect(parsed.transactions[0].type).toBe('EXPENSE');
    expect(parsed.transactions[0].amount).toBeCloseTo(45, 2);
    expect(parsed.transactions[0].title).toBe('REWE Filiale');
    expect(parsed.transactions[0].description).toContain('Obst & Gemüse');
  });

  it('validates WebDAV URLs and avoids duplicating .ivye2ee filenames', () => {
    expect(isValidHttpUrl('https://cloud.example.com/remote.php/dav/files/user/')).toBe(true);
    expect(isValidHttpUrl('javascript:alert(1)')).toBe(false);
    expect(
      joinWebDavUrl('https://cloud.example.com/dav/ivy-libre-vault.ivye2ee', 'ivy-libre-vault.ivye2ee')
    ).toBe('https://cloud.example.com/dav/ivy-libre-vault.ivye2ee');
    expect(
      joinWebDavUrl('https://cloud.example.com/dav/', 'ivy-libre-vault.ivye2ee')
    ).toBe('https://cloud.example.com/dav/ivy-libre-vault.ivye2ee');
  });

  it('computes exact balance adjustment entries and reports offline QR/OCR readiness', async () => {
    expect(computeBalanceAdjustment(420.15, 500.0)).toEqual({
      diff: 79.85,
      type: 'INCOME',
      amount: 79.85,
    });
    expect(computeBalanceAdjustment(500.0, 450.25)).toEqual({
      diff: -49.75,
      type: 'EXPENSE',
      amount: 49.75,
    });
    expect(computeBalanceAdjustment(100, 100.002)).toEqual({
      diff: 0,
      type: null,
      amount: 0,
    });

    const status = await getOcrCacheStatus();
    expect(status.qrReady).toBe(true);
    expect(typeof status.ocrModelCached).toBe('boolean');
  });

  it('rejects unsafe SVG/HTML/script attachments while keeping validated raster & PDF receipts', () => {
    expect(isAllowedReceiptMimeType('image/png')).toBe(true);
    expect(isAllowedReceiptMimeType('application/pdf')).toBe(true);
    expect(isAllowedReceiptMimeType('image/svg+xml')).toBe(false);
    expect(isAllowedReceiptMimeType('text/html')).toBe(false);

    const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const unsafeSvg = 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIj48L3N2Zz4=';
    const jsUri = 'javascript:alert(1)';

    expect(isSafeAttachmentDataUrl(validPng)).toBe(true);
    expect(isSafeAttachmentDataUrl(unsafeSvg)).toBe(false);
    expect(isSafeAttachmentDataUrl(jsUri)).toBe(false);

    const sanitized = sanitizeTransactionAttachments([
      { id: '1', name: 'receipt.png', mimeType: 'image/png', size: 120, dataUrl: validPng },
      { id: '2', name: 'evil.svg', mimeType: 'image/svg+xml', size: 64, dataUrl: unsafeSvg },
      { id: '3', name: 'spoof.png', mimeType: 'image/png', size: 32, dataUrl: jsUri },
    ]);
    expect(sanitized).toHaveLength(1);
    expect(sanitized?.[0].id).toBe('1');
  });

  it('blocks WebDAV path traversal segments and sanitizes merged remote attachments & negative amounts', () => {
    expect(
      joinWebDavUrl('https://cloud.example.com/dav/', '../../secret.ivye2ee')
    ).toBe('https://cloud.example.com/dav/secret.ivye2ee');

    const local = createSeedData();
    const remote = createSeedData();
    remote.updatedAt = '2099-01-01T00:00:00.000Z';
    remote.transactions = [
      {
        id: 'remote-bad-tx',
        type: 'EXPENSE',
        accountId: local.accounts[0]?.id ?? 'acc-1',
        amount: -450,
        title: 'Tampered Entry',
        dateTime: '2026-01-10T10:00:00.000Z',
        attachments: [
          {
            id: 'bad-att',
            name: 'payload.svg',
            mimeType: 'image/svg+xml',
            size: 50,
            dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
          },
        ],
      },
    ];
    remote.budgets = [
      {
        id: 'remote-bad-budget',
        name: 'Tampered Budget',
        amount: -100,
        categoryIds: [],
        accountIds: [],
        orderId: 0,
      },
    ];

    const merged = mergeWalletData(local, remote);
    const tx = merged.transactions.find((t) => t.id === 'remote-bad-tx');
    const budget = merged.budgets.find((b) => b.id === 'remote-bad-budget');
    expect(tx?.amount).toBe(0);
    expect(tx?.attachments).toBeUndefined();
    expect(budget?.amount).toBe(0);
  });

  it('blocks ReDoS-prone regex patterns in category rules while preserving valid patterns', () => {
    expect(isSafeRegexPattern('(a+)+$')).toBe(false);
    expect(isSafeRegexPattern('a++')).toBe(false);
    expect(isSafeRegexPattern('rewe|edeka|aldi')).toBe(true);
    expect(isSafeRegexPattern('a'.repeat(121))).toBe(false);

    const matched = matchCategoryRule('REWE Markt 42', undefined, 'EXPENSE', [
      {
        id: 'bad-rule',
        pattern: '(a+)+$',
        matchMode: 'regex',
        transactionType: 'EXPENSE',
        categoryId: 'cat-bad',
        enabled: true,
      },
      {
        id: 'good-rule',
        pattern: 'rewe|edeka',
        matchMode: 'regex',
        transactionType: 'EXPENSE',
        categoryId: 'cat-food',
        enabled: true,
      },
    ]);
    expect(matched?.id).toBe('good-rule');
  });

  it('embeds strict CSP meta tag and escapes HTML payloads in printable financial reports', () => {
    const seed = createSeedData();
    const html = buildFinancialReportHtml(
      [
        {
          id: 'xss-tx',
          type: 'EXPENSE',
          accountId: seed.accounts[0]?.id ?? 'acc-1',
          amount: 12.34,
          title: '<img src=x onerror=alert(1)>',
          description: '<script>alert(2)</script>',
          dateTime: '2026-02-01T12:00:00.000Z',
        },
      ],
      seed.accounts,
      seed.categories,
      'EUR',
      'Feb 2026 <script>'
    );
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';"/>`);
    expect(html).not.toContain('<script>alert(2)</script>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('advances dates accurately across WEEK, MONTH, and YEAR subscription cadences', () => {
    const weekly = advanceDate('2026-01-31T10:00:00.000Z', 1, 'WEEK');
    expect(weekly.slice(0, 10)).toBe('2026-02-07');

    const monthlyEnd = new Date(advanceDate('2026-01-31T10:00:00.000Z', 1, 'MONTH'));
    expect(monthlyEnd.getMonth()).toBe(1); // February, never skips into March

    const yearly = new Date(advanceDate('2026-03-15T10:00:00.000Z', 1, 'YEAR'));
    expect(yearly.getFullYear()).toBe(2027);
    expect(yearly.getMonth()).toBe(2);
  });
});


