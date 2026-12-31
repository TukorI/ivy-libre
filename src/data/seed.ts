import type { IvyWalletData } from '../types';

export function createSeedData(): IvyWalletData {
  const catFood = 'cat-food';
  const catBills = 'cat-bills';
  const catTransport = 'cat-transport';
  const catShopping = 'cat-shopping';
  const catSalary = 'cat-salary';
  const catHealth = 'cat-health';
  const catEntertainment = 'cat-entertainment';
  const catCoffee = 'cat-coffee';
  const catInvestments = 'cat-investments';

  return {
    version: 3,
    accounts: [],
    categories: [
      { id: catFood, name: 'Food & Groceries', color: '#F57A3D', icon: 'utensils', orderNum: 0 },
      { id: catBills, name: 'Bills & Rent', color: '#F53D3D', icon: 'home', orderNum: 1 },
      { id: catTransport, name: 'Transport', color: '#3193F5', icon: 'car', orderNum: 2 },
      { id: catShopping, name: 'Shopping', color: '#F53D99', icon: 'shopping-bag', orderNum: 3 },
      { id: catCoffee, name: 'Coffee & Drinks', color: '#F5D018', icon: 'coffee', orderNum: 4 },
      { id: catHealth, name: 'Health & Fitness', color: '#12B880', icon: 'heart-pulse', orderNum: 5 },
      { id: catEntertainment, name: 'Entertainment', color: '#5C3DF5', icon: 'film', orderNum: 6 },
      { id: catSalary, name: 'Salary', color: '#12B880', icon: 'briefcase', orderNum: 7 },
      { id: catInvestments, name: 'Dividends', color: '#3193F5', icon: 'trending-up', orderNum: 8 },
    ],
    transactions: [],
    budgets: [],
    savingGoals: [],
    categoryRules: [
      { id: 'rule-groc', pattern: 'rewe, edeka, lidl, aldi, billa, spar, interspar, eurospar, hofer, migros, coop, denner, mpreis, unimarkt, kaufland, penny, norma, whole foods, trader joe, market', matchMode: 'contains', categoryId: catFood, transactionType: 'EXPENSE', enabled: true },
      { id: 'rule-coffee', pattern: 'coffee, espresso, starbucks, bakery, bäckerei, cafe, café, tchibo, anker, ströck, der mann, aida, espresso bar', matchMode: 'contains', categoryId: catCoffee, transactionType: 'EXPENSE', enabled: true },
      { id: 'rule-bills', pattern: 'rent, miete, strom, gas, electricity, internet, fiber, vodafone, telekom, o2, magenta, drei, a1, swisscom, sunrise, salt, wien energie, verbund, evn, serafe, gis, orf', matchMode: 'contains', categoryId: catBills, transactionType: 'EXPENSE', enabled: true },
      { id: 'rule-transport', pattern: 'uber, bolt, db bahn, sbb, öbb, wiener linien, westbahn, zvv, klimaticket, asfinag, vignette, metro, fuel, tankstelle, shell, aral, omv, eni, avia, bp, coop pronto', matchMode: 'contains', categoryId: catTransport, transactionType: 'EXPENSE', enabled: true },
      { id: 'rule-health', pattern: 'apotheke, pharma, bipa, dm drogerie, sun store, coop vitality, gym, fitx, mcfit, clever fit, john reed, kieser', matchMode: 'contains', categoryId: catHealth, transactionType: 'EXPENSE', enabled: true },
      { id: 'rule-salary', pattern: 'payroll, gehalt, salary, lohn, salär, bezüge, pensionsversicherungsanstalt, bundesrechenzentrum, pva', matchMode: 'contains', categoryId: catSalary, transactionType: 'INCOME', enabled: true },
    ],
    loans: [],
    loanRecords: [],
    plannedPaymentRules: [],
    exchangeRates: [
      { baseCurrency: 'EUR', currency: 'USD', rate: 1.085, manualOverride: false },
      { baseCurrency: 'EUR', currency: 'CHF', rate: 0.945, manualOverride: false },
      { baseCurrency: 'EUR', currency: 'GBP', rate: 0.845, manualOverride: false },
    ],
    settings: {
      name: 'Mein Haushaltsbuch',
      currency: 'EUR',
      bufferAmount: 3000,
      theme: 'LIGHT',
      startDayOfMonth: 1,
      hideBalance: false,
      language: typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en',
      webdav: {
        url: '',
        username: '',
        filename: 'ivy-libre-vault.ivye2ee',
      },
      supportUrl: '',
      onboardingDismissed: false,
    },
    features: {
      sortCategoriesAscending: false,
      compactAccountsMode: false,
      compactCategoriesMode: false,
      showTitleSuggestions: true,
      showCategorySearchBar: true,
      hideTotalBalance: false,
      showDecimalNumber: true,
      showAccountColorsInTransactions: true,
    },
  };
}

/**
 * Rich, realistic DACH sandbox dataset for non-destructive Demo Mode exploration.
 */
export function createDemoData(): IvyWalletData {
  const base = createSeedData();
  const now = new Date();
  const daysAgo = (d: number) => {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - d, 11, 30, 0);
    return dt.toISOString();
  };
  const daysAhead = (d: number) => {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, 9, 0, 0);
    return dt.toISOString();
  };

  const accGiro = 'demo-acc-giro';
  const accSpar = 'demo-acc-spar';
  const accChf = 'demo-acc-chf';

  return {
    ...base,
    updatedAt: now.toISOString(),
    settings: {
      ...base.settings,
      name: 'Demo Haushaltsbuch (Sandbox)',
      onboardingDismissed: true,
    },
    accounts: [
      { id: accGiro, name: 'Girokonto (ING)', currency: 'EUR', color: '#5C3DF5', icon: 'landmark', includeInBalance: true, orderNum: 0 },
      { id: accSpar, name: 'Tagesgeld / Rücklage', currency: 'EUR', color: '#12B880', icon: 'piggy-bank', includeInBalance: true, orderNum: 1 },
      { id: accChf, name: 'Reisekonto CHF', currency: 'CHF', color: '#3193F5', icon: 'credit-card', includeInBalance: true, orderNum: 2 },
    ],
    transactions: [
      { id: 'demo-t0', type: 'INCOME', accountId: accGiro, amount: 3450, categoryId: 'cat-salary', title: 'Gehalt', description: 'Monatsgehalt netto', dateTime: daysAgo(28) },
      { id: 'demo-t1', type: 'INCOME', accountId: accSpar, amount: 4200, categoryId: 'cat-salary', title: 'Startbestand Rücklage', dateTime: daysAgo(45) },
      { id: 'demo-t2', type: 'INCOME', accountId: accChf, amount: 650, categoryId: 'cat-salary', title: 'CHF Startguthaben', dateTime: daysAgo(40) },
      { id: 'demo-t3', type: 'EXPENSE', accountId: accGiro, amount: 980, categoryId: 'cat-bills', title: 'Warmmiete Wohnung', dateTime: daysAgo(26) },
      { id: 'demo-t4', type: 'EXPENSE', accountId: accGiro, amount: 78.4, categoryId: 'cat-food', title: 'REWE Wocheneinkauf', tags: ['haushalt'], dateTime: daysAgo(12) },
      {
        id: 'demo-t5',
        type: 'EXPENSE',
        accountId: accGiro,
        amount: 112.5,
        title: 'dm & EDEKA Einkauf',
        splits: [
          { id: 'ds1', categoryId: 'cat-food', amount: 74.5 },
          { id: 'ds2', categoryId: 'cat-health', amount: 38.0 },
        ],
        dateTime: daysAgo(6),
      },
      { id: 'demo-t6', type: 'EXPENSE', accountId: accGiro, amount: 12.99, categoryId: 'cat-entertainment', title: 'Netflix', dateTime: daysAgo(35) },
      { id: 'demo-t7', type: 'EXPENSE', accountId: accGiro, amount: 15.99, categoryId: 'cat-entertainment', title: 'Netflix', description: 'Preiserhöhung erkannt', tags: ['abo'], dateTime: daysAgo(4) },
      { id: 'demo-t8', type: 'EXPENSE', accountId: accGiro, amount: 49.0, categoryId: 'cat-transport', title: 'Deutschlandticket DB', tags: ['abo', 'steuer'], dateTime: daysAgo(18) },
      { id: 'demo-t9', type: 'EXPENSE', accountId: accGiro, amount: 149.0, categoryId: 'cat-shopping', title: 'Ergonomische Tastatur Homeoffice', tags: ['steuer', 'werbungskosten'], dateTime: daysAgo(9) },
      { id: 'demo-t10', type: 'EXPENSE', accountId: accChf, amount: 44.8, categoryId: 'cat-food', title: 'Migros Zürich', tags: ['urlaub'], dateTime: daysAgo(7) },
      { id: 'demo-t11', type: 'TRANSFER', accountId: accGiro, toAccountId: accSpar, amount: 450, toAmount: 450, title: 'Monatliche Sparrate', dateTime: daysAgo(20) },
      { id: 'demo-t12', type: 'EXPENSE', accountId: accGiro, amount: 6.4, categoryId: 'cat-coffee', title: 'Bäckerei Espresso & Croissant', dateTime: daysAgo(2) },
      { id: 'demo-t13', type: 'EXPENSE', accountId: accGiro, amount: 84.2, categoryId: 'cat-food', title: 'LIDL Einkauf', dateTime: daysAgo(1) },
      { id: 'demo-t14', type: 'INCOME', accountId: accGiro, amount: 3450, categoryId: 'cat-salary', title: 'Gehalt', description: 'Aktueller Monat', dateTime: daysAgo(2) },
    ],
    budgets: [
      { id: 'demo-b1', name: 'Lebensmittel', amount: 450, categoryIds: ['cat-food'], accountIds: [], orderId: 0, rolloverEnabled: false, warnThresholdPct: 80 },
      { id: 'demo-b2', name: 'Shopping & Technik (Rollover)', amount: 220, categoryIds: ['cat-shopping'], accountIds: [], orderId: 1, rolloverEnabled: true, warnThresholdPct: 80 },
      { id: 'demo-b3', name: 'Kaffee & Freizeit', amount: 120, categoryIds: ['cat-coffee', 'cat-entertainment'], accountIds: [], orderId: 2, rolloverEnabled: true, warnThresholdPct: 85 },
    ],
    savingGoals: [
      { id: 'demo-g1', name: 'Notgroschen (3 Monate)', targetAmount: 6000, savedAmount: 3600, accountId: accSpar, color: '#12B880', icon: 'shield', orderNum: 0 },
      { id: 'demo-g2', name: 'Sommerurlaub Alpen', targetAmount: 1800, savedAmount: 750, targetDate: daysAhead(150).slice(0, 10), accountId: accSpar, color: '#3193F5', icon: 'plane', orderNum: 1 },
    ],
    loans: [
      { id: 'demo-l1', name: 'WG-Ausgleich (Alex)', amount: 64.5, type: 'LEND', color: '#5C3DF5', icon: 'users', orderNum: 0, accountId: accGiro, note: 'Gemeinsamer Wocheneinkauf 50/50', dateTime: daysAgo(5) },
    ],
    loanRecords: [],
    plannedPaymentRules: [
      { id: 'demo-p1', startDate: daysAhead(4), intervalN: 1, intervalType: 'MONTH', oneTime: false, type: 'EXPENSE', accountId: accGiro, amount: 980, categoryId: 'cat-bills', title: 'Warmmiete Wohnung' },
      { id: 'demo-p2', startDate: daysAhead(8), intervalN: 1, intervalType: 'MONTH', oneTime: false, type: 'EXPENSE', accountId: accGiro, amount: 68, categoryId: 'cat-bills', title: 'Strom & Glasfaser' },
      { id: 'demo-p3', startDate: daysAhead(24), intervalN: 1, intervalType: 'MONTH', oneTime: false, type: 'INCOME', accountId: accGiro, amount: 3450, categoryId: 'cat-salary', title: 'Gehalt' },
    ],
  };
}
