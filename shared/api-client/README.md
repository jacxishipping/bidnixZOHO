# Generated API client

`types.ts` is auto-generated from the live backend's OpenAPI spec.
**Do not edit by hand** — regenerate after any controller change.

## Regenerating

```bash
# 1. Make sure the backend is running on http://localhost:4000
npm run backend:dev      # or: npm run dev:all

# 2. Pull the spec and emit TS types.
npm run api:types
```

`api:types` calls `openapi-typescript` against `/api/docs-json` and writes
the result here. To regenerate from a file you already saved, use
`npm run api:types:from-file` after dropping `openapi.json` next to this README.

## Consuming

```ts
import type { paths } from '@/shared/api-client/types';

type CreateBidBody = paths['/api/bids']['post']['requestBody']['content']['application/json'];
type CreateBidResponse = paths['/api/bids']['post']['responses']['201']['content']['application/json'];
```

Combine with `fetch` (or whichever HTTP client you prefer) — the types
flow through automatically. For mobile we use the same file via a shared
TypeScript path alias.

## CI

The k8s-deploy workflow runs `npm run api:types` after the backend is up
and fails the build if the generated file drifts from the committed copy
(prevents merging controller changes without regenerating).
