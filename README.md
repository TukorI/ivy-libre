# Ivy Libre (Web — FOSS Rewrite)

A free, open-source, tracking-free **React + TypeScript + Tailwind CSS** rewrite of **Ivy Wallet / Ivy Libre**, designed to run completely locally in your browser with zero proprietary services.

## Privacy & FOSS Status

All proprietary and non-FOSS components from the original Android project have been removed:
- No Firebase (Crashlytics, Firestore, Analytics)
- No Google Services (`google-services.json`, Play Services, OAuth)
- No Play Store / Fastlane release tooling
- No telemetry, ads, polls, or external font CDNs
- All financial data is stored exclusively in your browser's `localStorage`

The only optional external request is the manual **Sync EUR Rates** button inside **Exchange Rates** (using the open `currency-api` EUR feed).

## Included Features

- **Overview**: Total balance, customizable buffer goal, monthly income/expense summary, upcoming/overdue planned payment actions, top spending donut chart, and recent entries
- **Accounts**: Multi-currency wallets, compact mode, include-in-balance toggle, starting balance, and period stats
- **Transactions**: Income, Expense, and cross-currency Transfer entries with an inline expression calculator (`45 + 12.5`), title suggestions, live search, and multi-filter ledger
- **Analytics & Reports**: Interactive category donut chart (Expenses / Income), 6-month cashflow bar chart, and filtered CSV export
- **Budgets**: Total, single-category, and multi-category spending caps with live progress bars
- **Categories**: Custom colors/icons, compact mode, optional search bar, and A–Z sorting
- **Loans**: Lent & Borrowed tracker with repayment/increase/interest history and optional linked transaction logging
- **Planned Payments**: One-time and recurring rules (`DAY`, `WEEK`, `MONTH`, `YEAR`) with Pay/Get and Skip actions
- **Exchange Rates**: Offline-first rates with manual overrides and opt-in EUR rate sync
- **Settings & Data Portability**: Light / Dark / AMOLED Black / System Auto themes, interface feature toggles, **Ivy CSV Import/Export** (15-column schema), and full **JSON Backup/Restore**

## Running Locally

```bash
npm install
npm run dev
```

App listens on port `3000`. Build for production with:

```bash
npm run build
```

## License

Licensed under **GPL-3.0**. See [LICENSE](./LICENSE).
