# BidManager Alignment: Schema Redesign

## Goal

Reshape the current data model from an internal auction operations app into a shared-account broker platform where:

- companies own auction accounts
- brokers manage customers and sub-brokers
- customers use assigned accounts without knowing auction credentials
- access, visibility, and bid limits are controlled centrally
- invoices, payments, and activity are traceable per customer, broker, and account

## Current Model Assessment

The existing schema in prisma/schema.prisma already gives a good foundation:

- User, Broker, Customer, Dealer support multi-role tenancy
- AuctionAccount stores platform credentials per dealer
- Vehicle, Bid, Purchase capture inventory and bidding outcomes
- AuditLog, NotificationEvent, RefreshToken, UserPushToken are reusable

The main limitation is structural:

- Dealer is currently acting as both business entity and access boundary
- AuctionAccount belongs only to Dealer, not to explicit assignments
- Vehicle and Bid are directly tied to brokerId and customerId, which makes account sharing rigid
- there is no model for account access grants, visibility policies, bid limits, invoice ownership, or sub-brokers

## Target Product Model

### Tenancy and hierarchy

Replace the dealer-centric model with a clearer business hierarchy:

1. Company
2. BrokerWorkspace
3. CustomerAccount
4. AuctionAccount
5. AccessGrant

This does not require removing Dealer immediately. The lowest-risk path is:

- keep Dealer as the persisted tenant row in phase 1
- introduce Company-facing names in service and UI layers
- add new assignment and policy tables around existing dealerId
- migrate naming later when functionality is stable

## Proposed New Core Models

### Company and broker hierarchy

Keep User.

Evolve Dealer into Company semantics or add a Company alias layer.

Add:

```prisma
model BrokerRelationship {
  id              String   @id @default(uuid()) @db.Uuid
  parentBrokerId  String   @db.Uuid
  childBrokerId   String   @db.Uuid
  companyId       String   @db.Uuid
  status          String
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  @@unique([parentBrokerId, childBrokerId])
  @@index([companyId])
}
```

Purpose:

- enables company -> broker -> sub-broker trees
- supports BidManager's broker management system

### Auction account access

Add a dedicated assignment layer instead of directly exposing dealer-owned accounts.

```prisma
model AuctionAccountAccessGrant {
  id                        String   @id @default(uuid()) @db.Uuid
  auctionAccountId          String   @db.Uuid
  companyId                 String   @db.Uuid
  brokerId                  String?  @db.Uuid
  customerId                String?  @db.Uuid
  grantedByUserId           String?  @db.Uuid
  status                    String
  canViewLiveBids           Boolean  @default(true)
  canPlacePreBids           Boolean  @default(true)
  canPlaceLiveBids          Boolean  @default(true)
  canViewInvoices           Boolean  @default(true)
  canViewPayments           Boolean  @default(true)
  hideAuctionCredentials    Boolean  @default(true)
  hideMaxBidFromCustomer    Boolean  @default(true)
  requireLogoutCode         Boolean  @default(false)
  logoutCodeHash            String?
  startsAt                  DateTime?
  endsAt                    DateTime?
  createdAt                 DateTime @default(now())
  updatedAt                 DateTime @updatedAt

  @@index([auctionAccountId])
  @@index([companyId])
  @@index([brokerId])
  @@index([customerId])
}
```

Purpose:

- expresses who can use which auction account
- separates account ownership from account usage
- supports temporary or revocable account sharing

### Bid and vehicle policy controls

Add per-customer limits and visibility policies.

```prisma
model CustomerAccountPolicy {
  id                        String   @id @default(uuid()) @db.Uuid
  customerId                String   @unique @db.Uuid
  companyId                 String   @db.Uuid
  maxBidAmount              Decimal? @db.Decimal(12, 2)
  maxActiveVehicles         Int?
  maxDailyBids              Int?
  allowLiveBidding          Boolean  @default(true)
  allowPreBidding           Boolean  @default(true)
  canSeeAuctionName         Boolean  @default(true)
  canSeeSellerName          Boolean  @default(true)
  canSeeExactFees           Boolean  @default(false)
  canSeeMaxBid              Boolean  @default(false)
  canSeeUnsheduledVehicles  Boolean  @default(false)
  notes                     String?
  createdAt                 DateTime @default(now())
  updatedAt                 DateTime @updatedAt

  @@index([companyId])
}
```

Purpose:

- implements bid protection and bid limits
- centralizes customer-specific visibility rules

### Session and device control

Add app session guardrails for shared account use.

```prisma
model CustomerDeviceSession {
  id                String   @id @default(uuid()) @db.Uuid
  customerId        String   @db.Uuid
  userId            String   @db.Uuid
  deviceId          String
  platform          String?
  appVersion        String?
  logoutProtected   Boolean  @default(false)
  lastSeenAt        DateTime @default(now())
  createdAt         DateTime @default(now())
  revokedAt         DateTime?

  @@index([customerId])
  @@index([userId])
  @@index([lastSeenAt])
}
```

Purpose:

- supports logout code protection
- enables device-level audit and revocation

### Vehicle assignment and provenance

The current Vehicle model directly stores brokerId and customerId. That is workable short-term but too rigid for reassignment history.

Add:

```prisma
model VehicleAssignment {
  id               String   @id @default(uuid()) @db.Uuid
  vehicleId        String   @db.Uuid
  companyId        String   @db.Uuid
  brokerId         String?  @db.Uuid
  customerId       String?  @db.Uuid
  auctionAccountId String?  @db.Uuid
  assignedByUserId String?  @db.Uuid
  status           String
  assignedAt       DateTime @default(now())
  endedAt          DateTime?

  @@index([vehicleId])
  @@index([companyId])
  @@index([brokerId])
  @@index([customerId])
  @@index([auctionAccountId])
}
```

Recommended change:

- keep brokerId and customerId on Vehicle for current API compatibility in phase 1
- treat VehicleAssignment as source of truth in phase 2
- later derive current assignee from latest active assignment

### Bid source and approval model

Current Bid is good but needs richer attribution and policy enforcement.

Add fields to Bid:

```prisma
model Bid {
  // existing fields
  source                String?   // mobile, web, sync, automation, admin
  auctionAccountId      String?   @db.Uuid
  accessGrantId         String?   @db.Uuid
  enteredByUserId       String?   @db.Uuid
  requestedAmount       Decimal?  @db.Decimal(12, 2)
  approvedAmount        Decimal?  @db.Decimal(12, 2)
  maxAllowedAmount      Decimal?  @db.Decimal(12, 2)
  rejectedReason        String?
}
```

Purpose:

- distinguishes customer intent from broker-approved or system-submitted bids
- supports approval workflows and policy validation

### Invoice and payment tracking

Purchase is too limited to cover BidManager's finance flow.

Add:

```prisma
model Invoice {
  id                  String   @id @default(uuid()) @db.Uuid
  companyId           String   @db.Uuid
  auctionAccountId    String?  @db.Uuid
  vehicleId           String?  @db.Uuid
  purchaseId          String?  @db.Uuid
  brokerId            String?  @db.Uuid
  customerId          String?  @db.Uuid
  externalInvoiceNo   String?
  status              String
  subtotal            Decimal? @db.Decimal(12, 2)
  fees                Decimal? @db.Decimal(12, 2)
  total               Decimal  @db.Decimal(12, 2)
  dueAt               DateTime?
  issuedAt            DateTime?
  paidAt              DateTime?
  metadata            Json?
  createdAt           DateTime @default(now())
  updatedAt           DateTime @updatedAt

  @@index([companyId])
  @@index([auctionAccountId])
  @@index([brokerId])
  @@index([customerId])
  @@index([status])
}

model Payment {
  id                 String   @id @default(uuid()) @db.Uuid
  invoiceId          String   @db.Uuid
  companyId          String   @db.Uuid
  customerId         String?  @db.Uuid
  amount             Decimal  @db.Decimal(12, 2)
  method             String?
  reference          String?
  status             String
  receivedAt         DateTime?
  createdAt          DateTime @default(now())
  updatedAt          DateTime @updatedAt

  @@index([invoiceId])
  @@index([companyId])
  @@index([customerId])
  @@index([status])
}
```

Purpose:

- supports unpaid, partially paid, overdue, and reconciled workflows
- lets the dashboard answer which customer owes what on which vehicle

### Customer activity and watchlists

Current WatchlistItem is broker-owned. BidManager needs customer watchlists.

Recommended change:

```prisma
model WatchlistItem {
  id          String   @id @default(uuid()) @db.Uuid
  brokerId    String?  @db.Uuid
  customerId  String?  @db.Uuid
  vehicleId   String   @db.Uuid
  notes       String?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  @@index([brokerId])
  @@index([customerId])
  @@index([vehicleId])
}
```

Constraint rule in service layer:

- exactly one of brokerId or customerId must be set

Add an explicit activity timeline:

```prisma
model ActivityEvent {
  id                 String   @id @default(uuid()) @db.Uuid
  companyId          String   @db.Uuid
  brokerId           String?  @db.Uuid
  customerId         String?  @db.Uuid
  auctionAccountId   String?  @db.Uuid
  vehicleId          String?  @db.Uuid
  bidId              String?  @db.Uuid
  invoiceId          String?  @db.Uuid
  type               String
  title              String
  body               String?
  metadata           Json?
  createdAt          DateTime @default(now())

  @@index([companyId])
  @@index([brokerId])
  @@index([customerId])
  @@index([vehicleId])
  @@index([type])
  @@index([createdAt])
}
```

## Existing Models to Keep

Keep with minimal changes:

- User
- RefreshToken
- NotificationEvent
- UserPushToken
- AuditLog
- LoginRateLimit

Keep but evolve:

- Dealer -> semantic transition toward Company
- Broker
- Customer
- Vehicle
- Bid
- Purchase
- AuctionAccount

## Recommended Phase 1 Schema Changes

If the goal is fastest path with minimum breakage, implement these first:

1. Add AuctionAccountAccessGrant
2. Add CustomerAccountPolicy
3. Add Invoice
4. Add Payment
5. Extend Bid with attribution and policy fields
6. Extend WatchlistItem with optional customerId
7. Add ActivityEvent

That gives the product most of BidManager's commercial value without forcing immediate replacement of Dealer, Vehicle, or Bid APIs.

## Recommended Phase 2 Schema Changes

1. Add VehicleAssignment
2. Add BrokerRelationship
3. Add CustomerDeviceSession
4. Move service logic from direct Vehicle.brokerId and Vehicle.customerId to active assignments
5. Introduce account-scoped permission resolution from access grants instead of dealer scope alone

## Migration Notes

### Data migration approach

For existing rows:

- create a default AuctionAccountAccessGrant for each auction account at the dealer level
- create CustomerAccountPolicy defaults for every existing customer
- backfill Invoice rows from Purchase where possible
- backfill ActivityEvent from Bid, Purchase, NotificationEvent, and AuditLog history

### API compatibility approach

During transition:

- preserve current endpoints
- compute legacy fields from new tables where possible
- avoid breaking mobile payloads until product semantics are stable

## Architectural Outcome

After these changes, the system can support:

- company-owned auction accounts
- broker and sub-broker delegation
- customer code login without auction credentials
- bid limits and visibility controls
- invoice and payment tracking per customer
- customer watchlists and activity histories
- auditability of every account and bidding action
