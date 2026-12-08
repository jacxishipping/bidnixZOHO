# Code quality guardrails

The repository opts into a few ratchets so that quality can only move in one
direction. All of them run in CI and all of them can be reproduced locally.

## Explicit `any` budget

`@typescript-eslint/no-explicit-any` is disabled in `eslint.config.cjs` because
the codebase still carries legacy `any`s (mostly Prisma payloads and third-party
SDK responses). Instead of a hard rule, the count is capped:

| File                           | Purpose                                  |
| ------------------------------ | ---------------------------------------- |
| `scripts/check-any-budget.cjs` | Counts violations with the rule forced   |
| `scripts/any-budget.json`      | The current ceiling and last update date |

```bash
npm run lint:any            # fails when the count exceeds the budget
npm run lint:any -- --update  # rewrites the budget after removals
```

Rules:

- **Never raise the budget.** Removing `any`s is expected; adding them is not.
  If a change genuinely needs a new `any`, discuss it in review first.
- When you remove `any`s, run `npm run lint:any -- --update` in the same change
  so the ratchet tightens immediately.
- Prefer real types (`unknown` plus narrowing, interfaces, generics) over casts.

## Generated API contract

`shared/api-client/openapi.json` and `shared/api-client/types.ts` are generated
from the NestJS route/DTO metadata, never hand-edited:

```bash
npm run api:spec           # regenerate
npm run api:contract:check # verify the checked-in files are current
```

CI fails when the checked-in contract is stale, which is what prevents the
backend and frontend from drifting apart silently.

## Soft delete

`src/database/soft-delete.extension.ts` documents the policy: request-facing
reads of soft-deletable models exclude deleted rows, either through
`PrismaService.safe` or an explicit `deletedAt: null` filter. Authorization
boundaries must always filter; background automation that genuinely needs
deleted rows uses the raw client with a comment explaining why.
