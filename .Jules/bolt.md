## 2024-05-22 - Missing memoization on derived array data

**Learning:** In this codebase, several pages perform array operations like `.reduce()` and `.filter()` during render to calculate totals (e.g. `visibleEstimatedValue` in `app/vehicles/page.tsx`, `totalRevenue` in `app/purchases/page.tsx`). Without memoization, these expensive array iterations run on every render, which is a specific performance bottleneck.
**Action:** Consistently use `useMemo` for derived states such as totals and aggregations to prevent unnecessary re-computations when data hasn't changed.
