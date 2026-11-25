# Bidnix MCP Server

Bidnix exposes a built-in, role-scoped **Model Context Protocol (MCP)** Streamable HTTP server at:

```text
https://bidnix.io/api/mcp
```

All tool calls require a valid Bidnix JWT (`Authorization: Bearer <token>`) and inherit the caller's exact RBAC permissions and dealer/broker/customer data scoping.

## Available Tools

| Category         | Tool                                                     | Roles                       |
| ---------------- | -------------------------------------------------------- | --------------------------- |
| Search & Analyze | `search_copart_lots`                                     | All                         |
| Search & Analyze | `decode_vin` (NHTSA vPIC + Open Safety Recalls)          | All                         |
| Search & Analyze | `estimate_landed_cost` (Copart Fees + Salvage Valuation) | All                         |
| Search & Analyze | `get_ai_lot_review`                                      | All                         |
| Desk Operations  | `list_pending_customer_bids`                             | `admin`, `dealer`, `broker` |
| Desk Operations  | `approve_or_reject_bid` (auto-enqueues Copart bid)       | `admin`, `broker`           |
| Desk Operations  | `check_live_auction_calendar`                            | All                         |
| Accounting       | `list_unpaid_invoices`                                   | All                         |
| Accounting       | `get_customer_balance`                                   | All                         |
| Accounting       | `summarize_dealer_revenue`                               | `admin`, `dealer`           |

## Example Client Configuration (Antigravity / Cursor / Claude)

```json
{
  "mcpServers": {
    "bidnix": {
      "url": "https://bidnix.io/api/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_BIDNIX_JWT_TOKEN"
      }
    }
  }
}
```

## Quick Smoke Test

```bash
curl -sS https://bidnix.io/api/mcp \
  -H "Authorization: Bearer $BIDNIX_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```
