# BidManager Alignment: Execution Checklist

## Current Status

### Implemented in this pass

1. Prisma Phase 1 schema foundation in [prisma/schema.prisma](prisma/schema.prisma)
2. new activity module in [src/modules/activity/activity.module.ts](src/modules/activity/activity.module.ts)
3. invoice module in [src/modules/invoices/invoices.module.ts](src/modules/invoices/invoices.module.ts)
4. payment module in [src/modules/payments/payments.module.ts](src/modules/payments/payments.module.ts)
5. auction account access grant API in [src/modules/auction-accounts/auction-account-access-grants.service.ts](src/modules/auction-accounts/auction-account-access-grants.service.ts)
6. customer policy API in [src/modules/customers/customer-policies.service.ts](src/modules/customers/customer-policies.service.ts)
7. customer watchlist ownership support in [src/modules/broker-workspace/broker-workspace.service.ts](src/modules/broker-workspace/broker-workspace.service.ts)
8. bid attribution and baseline policy enforcement in [src/modules/bids/bids.service.ts](src/modules/bids/bids.service.ts)
9. purchase activity logging in [src/modules/purchases/purchases.service.ts](src/modules/purchases/purchases.service.ts)
10. access-control wiring for new resources in [src/common/guards/rbac.guard.ts](src/common/guards/rbac.guard.ts)

## Phase 1 Checklist

### A. Database and Prisma

1. Generate the migration from [prisma/schema.prisma](prisma/schema.prisma)
2. Review generated SQL for nullable fields, defaults, and indexes
3. Apply migration in development
4. Backfill CustomerAccountPolicy rows for existing customers
5. Backfill baseline AuctionAccountAccessGrant rows for existing auction accounts
6. Optionally backfill Invoice rows from existing Purchase rows
7. Regenerate Prisma client in CI and deployment pipeline

### B. Access Grants

1. Verify create/list/update flows in [src/modules/auction-accounts/auction-account-access-grants.controller.ts](src/modules/auction-accounts/auction-account-access-grants.controller.ts)
2. Add stronger validation around grant overlap and duplicate active grants in [src/modules/auction-accounts/auction-account-access-grants.service.ts](src/modules/auction-accounts/auction-account-access-grants.service.ts)
3. Enforce logout-code verification flow in a later auth/session pass
4. Connect grants to live lane visibility in [src/modules/auction-accounts/auction-accounts.service.ts](src/modules/auction-accounts/auction-accounts.service.ts)

### C. Customer Policies

1. Verify upsert and list flows in [src/modules/customers/customer-policies.controller.ts](src/modules/customers/customer-policies.controller.ts)
2. Extend enforcement beyond maxBidAmount in [src/modules/bids/bids.service.ts](src/modules/bids/bids.service.ts)
3. Apply visibility masking for fees, seller, and max-bid fields in [src/modules/vehicles/vehicles.service.ts](src/modules/vehicles/vehicles.service.ts)
4. Apply policy-aware invoice masking in [src/modules/invoices/invoices.service.ts](src/modules/invoices/invoices.service.ts)

### D. Activity Timeline

1. Verify list/read endpoints in [src/modules/activity/activity.controller.ts](src/modules/activity/activity.controller.ts)
2. Add activity writes for live-bid executions in [src/modules/auction-accounts/auction-accounts.service.ts](src/modules/auction-accounts/auction-accounts.service.ts)
3. Add activity writes for notification-relevant watchlist changes in [src/modules/broker-workspace/broker-workspace.service.ts](src/modules/broker-workspace/broker-workspace.service.ts)
4. Add a broker/company activity view in the web app later

### E. Invoices and Payments

1. Verify create/list/read endpoints in [src/modules/invoices/invoices.controller.ts](src/modules/invoices/invoices.controller.ts)
2. Verify create/list/read endpoints in [src/modules/payments/payments.controller.ts](src/modules/payments/payments.controller.ts)
3. Add invoice status transition rules in [src/modules/invoices/invoices.service.ts](src/modules/invoices/invoices.service.ts)
4. Add payment reconciliation rules in [src/modules/payments/payments.service.ts](src/modules/payments/payments.service.ts)
5. Expose invoice and payment views on web and mobile

### F. Watchlists and Mobile Fit

1. Confirm customer watchlist flows still work through [src/modules/broker-workspace/broker-workspace.controller.ts](src/modules/broker-workspace/broker-workspace.controller.ts)
2. Update mobile wording from broker-only to actor-aware in [mobile/app/(tabs)/watchlist.tsx](<mobile/app/(tabs)/watchlist.tsx>)
3. Update lot-detail watchlist interactions in [mobile/app/lot/[id].tsx](mobile/app/lot/[id].tsx)
4. Update lots browsing watchlist assumptions in [mobile/app/(tabs)/lots.tsx](<mobile/app/(tabs)/lots.tsx>)

### G. RBAC Hardening

1. Add tests for new access resources in [src/common/guards/rbac.guard.spec.ts](src/common/guards/rbac.guard.spec.ts)
2. Validate customer scoping for invoices, payments, policies, and activity
3. Validate broker read-only restrictions for access grants
4. Replace dealer-only scoping with grant-aware scoping in a follow-up pass

### H. Tests

1. Add service tests for [src/modules/invoices/invoices.service.ts](src/modules/invoices/invoices.service.ts)
2. Add service tests for [src/modules/payments/payments.service.ts](src/modules/payments/payments.service.ts)
3. Add service tests for [src/modules/customers/customer-policies.service.ts](src/modules/customers/customer-policies.service.ts)
4. Add service tests for [src/modules/auction-accounts/auction-account-access-grants.service.ts](src/modules/auction-accounts/auction-account-access-grants.service.ts)
5. Add service tests for [src/modules/broker-workspace/broker-workspace.service.ts](src/modules/broker-workspace/broker-workspace.service.ts) customer watchlist flows

## Recommended Next Coding Order

1. Create and apply the Prisma migration
2. Add backfill scripts for policies and grants
3. Add RBAC tests for the new resources
4. Add service tests for invoices, payments, grants, and policies
5. Wire account grants into vehicle and live-bidding visibility
6. Update mobile and web UIs to consume invoices, payments, activity, and customer watchlists

## Verification Commands

```bash
npm run prisma:generate
npm run backend:typecheck
npx jest --config jest.config.cjs --runInBand src/modules/bids/bids.service.spec.ts src/modules/purchases/purchases.service.spec.ts
```
