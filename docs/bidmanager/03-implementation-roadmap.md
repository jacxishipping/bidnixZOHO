# BidManager Alignment: Implementation Roadmap

## Goal

Evolve JXbidding into a BidManager-style product without a full rewrite.

## Delivery Strategy

Build in phases that preserve current functionality while shifting the product center from dealer operations to shared-account broker management.

## Phase 0: Product Frame

### Outcome

Agree on product language, tenant model, and MVP scope before major code changes.

### Decisions to lock

1. Whether Dealer remains the stored tenant row for v1
2. Whether company and broker plans are both in MVP
3. Whether IAAI parity is required in MVP or later
4. Whether customer bids require approval or can be submitted directly
5. Whether invoice and payment tracking are read-only at launch or fully managed

### Deliverables

1. Finalized schema direction from 01-schema-redesign.md
2. Product terminology map:
   dealer -> company or broker workspace
3. Page inventory for broker web and customer mobile

## Phase 1: Data Model Foundation

### Outcome

Introduce the missing business entities without breaking current app flows.

### Backend work

1. Add AuctionAccountAccessGrant
2. Add CustomerAccountPolicy
3. Add Invoice
4. Add Payment
5. Add ActivityEvent
6. Extend Bid attribution fields
7. Extend WatchlistItem to support customer ownership

### Migration work

1. Backfill default policies for all customers
2. Backfill access grants for current auction accounts
3. Derive invoice records from purchases where possible
4. Backfill activity events from bids, purchases, and notifications

### Success criteria

1. Existing endpoints still function
2. New tables are populated for old tenants
3. No mobile-breaking payload changes yet

## Phase 2: Permission and Access Engine

### Outcome

Server-side permission resolution reflects who can use which account, see which data, and bid within which limits.

### Backend work

1. Introduce account access resolution service
2. Update RBAC to use access grants, not just dealer scope
3. Enforce CustomerAccountPolicy on bid creation and updates
4. Enforce visibility masking in vehicle, bid, invoice, and live-lane responses
5. Add revoke and suspend flows for account grants

### Files likely affected

1. src/common/guards/rbac.guard.ts
2. src/modules/auction-accounts/auction-accounts.service.ts
3. src/modules/bids/bids.service.ts
4. src/modules/vehicles/vehicles.service.ts
5. src/modules/live-bidding
6. src/auth/auth.service.ts

### Success criteria

1. A customer can only see vehicles and bids allowed by assigned account grants
2. A blocked customer cannot place over-limit bids
3. Hidden max-bid and hidden-cost policies are enforced by the API, not just the UI

## Phase 3: Broker Control Center Web App

### Outcome

Reposition the web app from admin panel to broker/company operations center.

### UX changes

1. Replace generic dashboard with account-sharing overview
2. Add auction account assignments page
3. Add customer policy editor
4. Add broker hierarchy and access management page
5. Add invoice and payment dashboard
6. Add activity timeline and audit views

### Web information architecture

Recommended top-level navigation:

1. Overview
2. Auction Accounts
3. Customers
4. Brokers
5. Activity
6. Invoices
7. Payments
8. Live Lanes
9. Settings

### Files likely affected

1. app/page.tsx
2. components/layout/sidebar.tsx
3. app/customers
4. app/brokers
5. app/settings
6. new routes for invoices, payments, assignments, and activity

### Success criteria

1. A broker admin can assign accounts to customers from the web UI
2. A broker admin can change per-customer rules from the web UI
3. The product reads as a broker SaaS, not a generic admin panel

## Phase 4: Customer-First Mobile Experience

### Outcome

Make the mobile app feel like the customer-facing bidding product rather than a simplified internal dashboard.

### Mobile work

1. Split broker and customer dashboards cleanly
2. Make watchlists customer-owned
3. Surface only permitted accounts and vehicles
4. Mask hidden fields based on policy
5. Add customer statement and payment status views
6. Add device session and logout-code flows
7. Add clearer activity and alert feeds

### Files likely affected

1. mobile/app/(tabs)/dashboard.tsx
2. mobile/app/(tabs)/lots.tsx
3. mobile/app/(tabs)/bids.tsx
4. mobile/app/(tabs)/watchlist.tsx
5. mobile/app/(tabs)/invoices.tsx
6. mobile/store/auth-store.ts
7. mobile/lib/api.ts

### Success criteria

1. A customer logs in with code and only sees assigned account data
2. Policy masking works consistently across all mobile screens
3. The app supports watchlist, bidding, invoices, and alerts in a coherent customer workflow

## Phase 5: Finance and Operational Depth

### Outcome

Complete the business workflows that make the product commercially valuable.

### Backend and UI work

1. Invoice states: draft, issued, due, overdue, paid, partially_paid
2. Payment recording and reconciliation
3. Customer balances and statements
4. Payment reminders and overdue alerts
5. CSV exports and filtered finance reports

### Success criteria

1. Broker can answer what each customer owes right now
2. Invoice-to-vehicle and invoice-to-account traceability is complete
3. Payment state is visible across web and mobile

## Phase 6: Multi-Broker Company Features

### Outcome

Support the company plan with broker management at scale.

### Work

1. Add BrokerRelationship and broker tree management
2. Add account allocation by broker
3. Add activity rollups across brokers and customers
4. Add quotas and plan-aware limits
5. Add API keys and external integration surface

### Success criteria

1. A company can invite brokers and allocate accounts to them
2. Company admins can see activity across broker networks
3. Broker boundaries are enforced without custom manual workarounds

## Phase 7: Platform Parity and Hardening

### Outcome

Finish parity and prepare the product for scale.

### Work

1. Improve IAAI implementation to near-Copart parity
2. Add stronger observability around sync and bidding jobs
3. Add integration contract tests for account grants and bid policy enforcement
4. Add performance and load validation for live lanes and notifications
5. Add audit review tools for support and compliance

### Success criteria

1. Both core auction platforms are commercially usable
2. High-risk flows are covered by automated tests
3. Operational incidents are diagnosable from logs and audit data

## Suggested Delivery Sequence

If you want the shortest path to a convincing BidManager-like MVP, do this order:

1. Phase 1
2. Phase 2
3. Phase 3
4. Phase 4
5. Phase 5

Delay Phase 6 and Phase 7 unless the target customer requires them immediately.

## MVP Definition

A realistic MVP should include:

1. code login for brokers and customers
2. shared auction account assignments
3. customer bid and visibility policies
4. customer watchlist and bidding flow
5. broker web control center
6. invoice and payment status tracking

Exclude from MVP unless demanded:

1. full company broker tree management
2. public API product
3. complete IAAI parity
4. advanced analytics and exports

## Immediate Next Build Step

The next implementation task should be:

1. add the new Prisma entities and migration plan
2. then wire policy enforcement into bid creation and vehicle visibility

Without that, UI work will remain cosmetic and the app will still not behave like BidManager.
