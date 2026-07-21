# BidManager Alignment: Gap Matrix

## Summary

The repo is not starting from zero. It already contains meaningful platform pieces:

- web dashboard
- mobile app
- Nest backend
- Prisma data model
- Copart automation
- live bidding transport
- broker/customer code login

The main gap is not infrastructure. The main gap is product semantics.

## Gap Matrix

| Capability                     | BidManager expectation                                                               | Current state in JXbidding                                           | Gap level | Notes                                             |
| ------------------------------ | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------- | --------- | ------------------------------------------------- |
| Company-owned auction accounts | A company or broker network connects Copart and IAAI accounts and shares them safely | Auction accounts exist and are stored per dealer                     | Medium    | Good base, but ownership is too flat              |
| Shared account access          | Customers use assigned auction accounts without seeing credentials                   | No explicit access grant model                                       | High      | Core missing capability                           |
| Broker hierarchy               | Company can manage brokers and sub-brokers                                           | Broker exists, but no broker tree or delegation graph                | High      | Required for company plan                         |
| Customer login by code         | Customers enter access code instead of auction credentials                           | Implemented in auth flow                                             | Low       | Strong match                                      |
| Broker login by code           | Broker can access mobile desk with code                                              | Implemented in auth flow                                             | Low       | Strong match                                      |
| Customer-first mobile app      | Mobile app resembles auction workflow and customer desk                              | Mobile app already has bids, lots, live bidding, watchlist, invoices | Medium    | Needs customer-specific data ownership and polish |
| Broker control center          | Web dashboard focused on account sharing, customer access, and oversight             | Web app is still admin/dealer panel oriented                         | High      | Product positioning mismatch                      |
| Bid protection                 | Hide max bids, hide unscheduled vehicles, restrict customer visibility               | No policy engine for this                                            | High      | Must be added in schema and services              |
| Bid limits                     | Per-customer dollar cap and vehicle cap                                              | No per-customer policy model                                         | High      | Must be enforced server-side                      |
| Approval workflow              | Optional broker approval before bid submission                                       | Not modeled                                                          | Medium    | Useful for larger companies                       |
| Real-time live bidding         | Real-time bid updates and lane monitoring                                            | Implemented with live-bidding module and sockets                     | Low       | Reusable strength                                 |
| Copart support                 | Deep production-grade support                                                        | Strongest implemented platform path                                  | Low       | Existing advantage                                |
| IAAI support                   | Comparable platform support                                                          | Present in enums and model, but appears shallow                      | High      | Commercial gap if parity is expected              |
| Watchlists                     | Customer can watch vehicles and broker can monitor it                                | Watchlist exists, but broker-owned                                   | Medium    | Needs customer ownership                          |
| Saved searches                 | Customer/broker can save discovery filters                                           | Broker saved searches exist                                          | Medium    | Needs customer version and UX work                |
| Invoice tracking               | Dashboard ties invoices to customers and accounts                                    | Purchases exist; invoice model does not                              | High      | Major missing business flow                       |
| Payment tracking               | Track unpaid, due, overdue, and paid states                                          | Not implemented as first-class domain                                | High      | Must exist for BidManager parity                  |
| Account statements             | See what each customer owes or paid                                                  | Not implemented                                                      | High      | Needed for finance operations                     |
| Activity timeline              | Track exactly who bid on what and when                                               | AuditLog exists, but no product-facing timeline                      | Medium    | Data exists, product layer missing                |
| Notifications                  | Customer and broker get bid and watchlist notifications                              | Notifications exist                                                  | Medium    | Need more event types and preferences             |
| API access                     | Company can use API keys and sync external systems                                   | No visible API key product layer                                     | High      | Important if parity matters                       |
| Access revocation              | Company can revoke account usage quickly                                             | Not explicit                                                         | High      | Must be tied to access grants and sessions        |
| Device protection              | Prevent unauthorized logout or sign-out                                              | No device/logout policy model                                        | High      | Missing BidManager-style feature                  |
| Billing plans and quotas       | Plan-level account and customer limits                                               | Not implemented                                                      | Medium    | Needed later, not day 1                           |
| Reporting and exports          | Export customer, bid, and invoice data                                               | CSV utility exists, but not productized reporting                    | Medium    | Can come after core model                         |
| Multi-tenant auditability      | Company can review broker/customer activity                                          | AuditLog exists                                                      | Medium    | Good backend base, missing dashboard views        |

## What Is Already Strong

These are the parts worth preserving and building on:

### Backend platform base

- NestJS module structure is already large enough for a serious SaaS backend
- Prisma schema is organized and covers core auction entities
- Redis/BullMQ/socket support is already in place

### Auction integration base

- Copart automation appears to be one of the strongest parts of the codebase
- live bidding is already more advanced than most early-stage admin panels

### Mobile direction

- the mobile product direction is closer to BidManager than the web app
- code-based login is already aligned with the target product story

## What Is Most Misaligned

These are the highest-value corrections:

### 1. Product boundary

Current app identity:

- internal bidding and dealer operations system

Target app identity:

- managed account-sharing platform for brokers and shipping companies

### 2. Primary actor model

Current primary actor:

- dealer/admin

Target primary actor:

- company owner, broker, sub-broker, customer using shared auction access

### 3. Money flow

Current money flow:

- purchase record only

Target money flow:

- invoice ledger, due tracking, payment status, account statement, customer responsibility

## Recommended Priority Order

If the target is BidManager-like parity, prioritize gaps in this order:

1. Shared account access grants
2. Customer policy and bid limits
3. Broker hierarchy and delegation
4. Invoice and payment models
5. Customer-owned watchlist and activity timeline
6. Web product repositioning
7. IAAI parity
8. API product surface

## Bottom Line

This repo already solves several hard technical problems.

It does not yet solve the main business problem that BidManager sells:

- safe auction account sharing with broker and customer controls
- full financial traceability by customer and account
- a company-level broker management system

That means the fastest path is not a rewrite. The fastest path is a product-model rebuild on top of the existing stack.
