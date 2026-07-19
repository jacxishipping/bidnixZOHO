# Testing

## Browser E2E

The role-navigation test exercises login, role-specific navigation, and protected routes in a running frontend and backend. It requires a seeded environment and role credentials; it does not contact Copart.

```powershell
$env:JXBIDDING_BASE_URL = 'http://localhost:3000'
$env:JXBIDDING_ADMIN_EMAIL = 'admin@example.com'
$env:JXBIDDING_ADMIN_PASSWORD = '...'
$env:JXBIDDING_DEALER_EMAIL = 'dealer@example.com'
$env:JXBIDDING_DEALER_PASSWORD = '...'
$env:JXBIDDING_BROKER_CODE = '...'
$env:JXBIDDING_CUSTOMER_EMAIL = 'customer@example.com'
$env:JXBIDDING_CUSTOMER_PASSWORD = '...'
npm run test:e2e:roles
```

Set `JXBIDDING_HEADLESS=false` to inspect the test in a browser.

## Live-Bidding Load Test

The k6 scenario opens Socket.IO WebSocket connections and measures the anonymous `heartbeat` acknowledgement. It never joins rooms, authenticates, creates bids, or invokes Copart.

Install [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) and run it against a local or approved non-production environment:

```powershell
$env:LIVE_BIDDING_URL = 'ws://localhost:4000'
$env:LIVE_BIDDING_ORIGIN = 'http://localhost:3000'
npm run test:load:live-bidding
```

The default scenario ramps to 25 virtual users. Override it with k6 options only after establishing the target environment's capacity and approval window.
