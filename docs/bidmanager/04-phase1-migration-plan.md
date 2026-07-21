# BidManager Alignment: Phase 1 Migration Plan

## Goal

Roll out the new Phase 1 Prisma models safely while preserving the current app flows.

## Implemented Schema Changes

The following schema edits are now in prisma/schema.prisma:

1. new enums for access grants, invoices, payments, bid source, and activity types
2. new models:
   - AuctionAccountAccessGrant
   - CustomerAccountPolicy
   - Invoice
   - Payment
   - ActivityEvent
3. extended Bid with attribution and policy-related fields
4. extended WatchlistItem to support customer-owned watchlists
5. added supporting relations from Dealer, Broker, Customer, Vehicle, Purchase, and AuctionAccount

## Recommended Migration Sequence

### Step 1: Generate and review the migration locally

Run:

```bash
npm run prisma:generate
npx prisma migrate dev --name phase1_bidmanager_foundation
```

Review the generated SQL before applying it outside development.

## Step 2: Apply only additive schema changes first

This Phase 1 schema is intentionally additive:

1. new tables are added
2. new Bid fields are nullable or defaulted
3. WatchlistItem adds nullable customerId while preserving brokerId support

This keeps the migration low-risk and avoids immediate breakage to current API consumers.

## Step 3: Backfill baseline data

### 3.1 Create default customer policies

Backfill one CustomerAccountPolicy row per existing customer if missing.

Suggested backfill logic:

```ts
for each customer:
  if no policy exists:
    create policy with dealerId = customer.dealerId
```

Suggested location:

1. new one-off script under scripts/
2. or a temporary Prisma seed extension

### 3.2 Create baseline auction account grants

Existing auction accounts do not yet have explicit grants.

Recommended initial backfill:

1. create one dealer-scoped baseline grant row per auction account
2. leave brokerId and customerId null
3. set status = active
4. default all visibility booleans to current permissive behavior

Reason:

This preserves existing functionality while the application moves toward explicit broker/customer assignment.

### 3.3 Backfill invoices from purchases where useful

If you want immediate finance visibility:

1. create Invoice rows for purchases that do not already have one
2. map purchase totalCost -> invoice total
3. map purchase fees -> invoice fees
4. set status = draft or issued depending on your accounting preference

Recommended rule for conservative rollout:

1. create draft invoices first
2. do not mark any backfilled invoice as paid automatically unless there is an authoritative payment source

### 3.4 Backfill activity timeline

Optional but recommended.

Seed ActivityEvent rows from:

1. Bid history
2. Purchase rows
3. Notification events

If timeline backfill is deferred, the product can still operate because new activity is already written by the Phase 1 implementation.

## Step 4: Deploy application code after migration

Deploy order:

1. database migration
2. prisma client generation in CI/build
3. backend deployment
4. frontend/mobile deployment if needed

Why this order matters:

The backend now queries the new tables. The schema must exist before the new backend build starts serving traffic.

## Step 5: Run post-deploy checks

### Database checks

Verify counts for:

1. CustomerAccountPolicy
2. AuctionAccountAccessGrant
3. Invoice
4. Payment
5. ActivityEvent

### API checks

Verify these endpoints:

1. GET /activity
2. GET /invoices
3. GET /payments
4. GET /auction-account-access-grants
5. GET /customer-policies
6. POST /broker-workspace/watchlist as broker
7. POST /broker-workspace/watchlist as customer
8. POST /bids with a customer policy limit in place

### Behaviour checks

1. existing bid creation still works
2. existing purchase creation still works
3. new bids create activity rows
4. new purchases create activity rows
5. invoice creation writes activity
6. payment creation writes activity

## Rollback Strategy

### Low-risk rollback

If the new tables are unused or lightly used:

1. roll back the application deployment first
2. keep the new tables in place temporarily
3. avoid destructive down-migrations during incident response

This is preferred because the migration is additive.

### Hard rollback

Only if required:

1. export rows from new tables
2. remove dependent application code
3. perform an explicit down migration in a maintenance window

## Suggested Backfill Script Order

If you create a one-off script, do it in this order:

1. backfill customer policies
2. backfill baseline account grants
3. backfill invoices from purchases
4. optionally backfill activity events

## Recommended Commands

```bash
npm run prisma:generate
npx prisma migrate dev --name phase1_bidmanager_foundation
npm run backend:typecheck
npx jest --config jest.config.cjs --runInBand src/modules/bids/bids.service.spec.ts src/modules/purchases/purchases.service.spec.ts
```

## Immediate Follow-up Migration

After this Phase 1 foundation is stable, the next migration should focus on:

1. policy enforcement hardening
2. account-assignment resolution in RBAC and vehicle visibility
3. explicit company/broker hierarchy tables

Do not rush into destructive tenant renames before the Phase 1 tables are populated and used in production.
