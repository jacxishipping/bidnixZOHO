# Manual / Ad‑hoc Scripts

These TypeScript and JavaScript files were originally scattered at the repo
root. They are **not** part of the automated test suite (Jest only collects
`src/**/*.spec.ts` per [jest.config.cjs](../../jest.config.cjs)) and they are
not invoked by any `npm` script.

They are kept for manual debugging of Copart scraping, DB access checks, job
runs, and similar one‑off exercises. Run individual files with:

```bash
npx ts-node --project tsconfig.backend.json scripts/manual/<file>.ts
# or, for the .js helpers:
node scripts/manual/<file>.js
```

If a script becomes obsolete, please delete it instead of letting it rot here.
