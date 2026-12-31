export type TransactionType = 'INCOME' | 'EXPENSE' | 'TRANSFER';
export type IntervalType = 'DAY' | 'WEEK' | 'MONTH' | 'YEAR';
export type LoanType = 'BORROW' | 'LEND';
export type LoanRecordType = 'INCREASE' | 'DECREASE';
export type ThemeMode = 'LIGHT' | 'DARK' | 'AMOLED_DARK' | 'AUTO';

export interface Account {
  id: string;
  name: string;
  currency: string;
  color: string;
  icon: string;
  includeInBalance: boolean;
  orderNum: number;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  icon: string;
  orderNum: number;
}

export interface SplitPart {
  id: string;
  categoryId?: string;
  amount: number;
  note?: string;
}

export interface TransactionAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}

export interface SharedExpenseSplit {
  partnerName: string;
  partnerSharePct: number; // e.g., 50 means partner owes 50%
  partnerAmount: number;
  loanId?: string;
  loanRecordId?: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  accountId: string;
  amount: number;
  toAccountId?: string;
  toAmount?: number;
  categoryId?: string;
  splits?: SplitPart[];
  tags?: string[];
  attachments?: TransactionAttachment[];
  sharedSplit?: SharedExpenseSplit;
  title?: string;
  description?: string;
  dateTime: string; // ISO string
  dueDate?: string; // ISO string if planned/unsettled
  recurringRuleId?: string;
  paidForDateTime?: string;
  loanId?: string;
  loanRecordId?: string;
}

export interface Budget {
  id: string;
  name: string;
  amount: number;
  categoryIds: string[]; // empty = total budget
  accountIds: string[]; // empty = all accounts
  orderId: number;
  rolloverEnabled?: boolean;
  warnThresholdPct?: number; // default 80
}

export interface SavingGoal {
  id: string;
  name: string;
  targetAmount: number;
  savedAmount: number;
  targetDate?: string; // YYYY-MM-DD
  accountId?: string;
  color: string;
  icon: string;
  orderNum: number;
}

export interface CategoryRule {
  id: string;
  pattern: string; // comma-separated keywords or regex
  matchMode: 'contains' | 'exact' | 'regex';
  categoryId: string;
  transactionType: 'ALL' | 'EXPENSE' | 'INCOME';
  enabled: boolean;
}

export interface Loan {
  id: string;
  name: string;
  amount: number;
  type: LoanType;
  color: string;
  icon: string;
  orderNum: number;
  accountId?: string;
  note?: string;
  dateTime?: string;
}

export interface LoanRecord {
  id: string;
  loanId: string;
  amount: number;
  note?: string;
  dateTime: string;
  interest: boolean;
  accountId?: string;
  convertedAmount?: number;
  loanRecordType: LoanRecordType;
}

export interface PlannedPaymentRule {
  id: string;
  startDate: string;
  intervalN: number;
  intervalType: IntervalType;
  oneTime: boolean;
  type: TransactionType;
  accountId: string;
  amount: number;
  categoryId?: string;
  title?: string;
  description?: string;
}

export interface ExchangeRate {
  baseCurrency: string;
  currency: string;
  rate: number;
  manualOverride: boolean;
}

export interface FeatureFlags {
  sortCategoriesAscending: boolean;
  compactAccountsMode: boolean;
  compactCategoriesMode: boolean;
  showTitleSuggestions: boolean;
  showCategorySearchBar: boolean;
  hideTotalBalance: boolean;
  showDecimalNumber: boolean;
  showAccountColorsInTransactions: boolean;
}

export interface WebDavConfig {
  url: string;
  username: string;
  filename: string;
  lastSyncAt?: string;
}

export interface AppSettings {
  name: string;
  currency: string;
  bufferAmount: number;
  theme: ThemeMode;
  startDayOfMonth: number;
  hideBalance: boolean;
  language?: 'en' | 'de';
  pinHash?: string;
  pinSalt?: string;
  pinAlgorithm?: 'pbkdf2-sha256' | 'sha256';
  webauthnCredentialId?: string;
  webauthnLabel?: string;
  autoLockOnBlur?: boolean;
  autoLockMinutes?: number;
  localEncryptionEnabled?: boolean;
  supportUrl?: string;
  onboardingDismissed?: boolean;
  webdav?: WebDavConfig;
}

export interface IvyWalletData {
  version: number;
  updatedAt?: string;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  savingGoals: SavingGoal[];
  categoryRules: CategoryRule[];
  loans: Loan[];
  loanRecords: LoanRecord[];
  plannedPaymentRules: PlannedPaymentRule[];
  exchangeRates: ExchangeRate[];
  settings: AppSettings;
  features: FeatureFlags;
}

export type AppScreen =
  | 'home'
  | 'accounts'
  | 'transactions'
  | 'analytics'
  | 'budgets'
  | 'goals'
  | 'categories'
  | 'loans'
  | 'planned'
  | 'exchange-rates'
  | 'sync'
  | 'settings';

export interface TimePeriod {
  month: number; // 0-11
  year: number;
  mode: 'month' | 'year' | 'all';
}

export const IVY_PALETTE = [
  { name: 'Purple', hex: '#5C3DF5' },
  { name: 'Green', hex: '#12B880' },
  { name: 'Blue', hex: '#3193F5' },
  { name: 'Orange', hex: '#F57A3D' },
  { name: 'Red', hex: '#F53D3D' },
  { name: 'Pink', hex: '#F53D99' },
  { name: 'Yellow', hex: '#F5D018' },
  { name: 'Slate', hex: '#4B5563' },
];

export const COMMON_CURRENCIES = [
  { code: 'USD', name: 'US Dollar', symbol: '$' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'GBP', name: 'British Pound', symbol: '£' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥' },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥' },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹' },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$' },
  { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$' },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr' },
  { code: 'PLN', name: 'Polish Zloty', symbol: 'zł' },
  { code: 'BGN', name: 'Bulgarian Lev', symbol: 'лв' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' },
];

export const ICON_CHOICES = [
  'wallet',
  'landmark',
  'credit-card',
  'banknote',
  'piggy-bank',
  'briefcase',
  'utensils',
  'shopping-cart',
  'car',
  'home',
  'zap',
  'heart-pulse',
  'plane',
  'film',
  'graduation-cap',
  'gift',
  'coffee',
  'smartphone',
  'dumbbell',
  'music',
  'shopping-bag',
  'trending-up',
  'repeat',
  'shield',
  'paw-print',
  'wrench',
  'book-open',
  'globe',
];
