# Generated API client

`types.ts` is auto-generated from the live backend's OpenAPI spec.
**Do not edit by hand** — regenerate after any controller change.

## Regenerating

```bash
# Regenerate openapi.json from the Nest controllers, then the TS types.
npm run api:spec
npm run api:types:from-file
```

`api:spec` boots the Nest dependency graph without listening or touching the
database and writes `openapi.json` here. `api:types:from-file` turns that
document into `types.ts` with `openapi-typescript`.

To pull the spec from a running backend instead, start it on
http://localhost:4000 and run `npm run api:types`.

## Drift check

`npm run api:contract:check` regenerates both files and fails when the
committed contract differs. CI runs it on every pull request, so a controller
or DTO change that is not reflected in the client fails the build.

## Consuming

```ts
import type { paths } from '@/shared/api-client/types';

type CreateBidBody = paths['/api/bids']['post']['requestBody']['content']['application/json'];
type CreateBidResponse =
  paths['/api/bids']['post']['responses']['201']['content']['application/json'];
```

Combine with `fetch` (or whichever HTTP client you prefer) — the types
flow through automatically. For mobile we use the same file via a shared
TypeScript path alias.
