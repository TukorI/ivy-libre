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
      supportUrl: 'https://buymeacoffee.com/tukori',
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
