import { BidStatus, InvoiceStatus } from '@prisma/client';

import { Role } from '../../common/enums/role.enum';
import { McpService } from './mcp.service';

describe('McpService', () => {
  const adminActor = { id: 'admin-1', email: 'admin@bidnix.io', role: Role.ADMIN };
  const customerActor = { id: 'cust-user-1', email: 'buyer@bidnix.io', role: Role.CUSTOMER };

  function buildService(overrides: Record<string, any> = {}) {
    return new McpService(
      overrides.prisma ?? ({} as any),
      overrides.vehicles ??
        ({ searchPublicCopartInventory: jest.fn(), findOneDetailed: jest.fn() } as any),
      overrides.vinDecoder ?? ({ decodeVin: jest.fn(), getSafetyRecallsByVin: jest.fn() } as any),
      overrides.aiInsights ?? ({ reviewLot: jest.fn(), auditScrape: jest.fn() } as any),
      overrides.bids ?? ({ findAll: jest.fn(), approveCustomerRequest: jest.fn() } as any),
      overrides.invoices ?? ({ findAll: jest.fn() } as any),
      overrides.payments ?? ({ findAll: jest.fn() } as any),
      overrides.analytics ?? ({ getDashboard: jest.fn() } as any),
      overrides.auctionAccounts ??
        ({ findAll: jest.fn(), getCachedAuctionCalendar: jest.fn() } as any),
      overrides.copartSession ?? ({ scrapeAuctionCalendar: jest.fn() } as any),
    );
  }

  it('responds to initialize and filters tools/list by actor role', async () => {
    const service = buildService();

    const init = await service.handleRpc(
      { jsonrpc: '2.0', id: 1, method: 'initialize' },
      adminActor,
    );
    expect(init?.result).toEqual(
      expect.objectContaining({ serverInfo: { name: 'bidnix-mcp', version: '1.0.0' } }),
    );

    const adminList = (await service.handleRpc(
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      adminActor,
    )) as any;
    const customerList = (await service.handleRpc(
      { jsonrpc: '2.0', id: 3, method: 'tools/list' },
      customerActor,
    )) as any;

    const adminNames = adminList.result.tools.map((t: any) => t.name);
    const customerNames = customerList.result.tools.map((t: any) => t.name);

    expect(adminNames).toContain('approve_or_reject_bid');
    expect(adminNames).toContain('summarize_dealer_revenue');
    expect(customerNames).not.toContain('approve_or_reject_bid');
    expect(customerNames).not.toContain('summarize_dealer_revenue');
  });

  it('blocks customers from invoking broker-only tools even if called directly', async () => {
    const service = buildService();
    const res = await service.handleRpc(
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'approve_or_reject_bid', arguments: { bidId: 'b1', approved: true } },
      },
      customerActor,
    );

    expect(res?.error?.code).toBe(-32003);
  });

  it('executes estimate_landed_cost with valuation and list_unpaid_invoices', async () => {
    const invoices = {
      findAll: jest.fn().mockResolvedValue({
        data: [
          { id: 'inv-1', status: InvoiceStatus.issued, total: 5000 },
          { id: 'inv-2', status: InvoiceStatus.paid, total: 3000 },
        ],
        total: 2,
      }),
    };
    const bids = {
      approveCustomerRequest: jest
        .fn()
        .mockResolvedValue({ id: 'b1', status: BidStatus.submitted }),
    };
    const service = buildService({ invoices, bids });

    const costRes = (await service.handleRpc(
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'estimate_landed_cost',
          arguments: {
            bidAmount: 5000,
            year: 2021,
            damage: 'FRONT END',
            estimatedRetailValue: 18000,
          },
        },
      },
      adminActor,
    )) as any;

    expect(costRes.result.structuredContent.landedCost.totalLandedCost).toBeGreaterThan(5000);
    expect(costRes.result.structuredContent.valuation.estimatedCleanRetail).toBe(18000);

    const unpaidRes = (await service.handleRpc(
      {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: { name: 'list_unpaid_invoices', arguments: {} },
      },
      adminActor,
    )) as any;

    expect(unpaidRes.result.structuredContent.total).toBe(1);
    expect(unpaidRes.result.structuredContent.data[0].id).toBe('inv-1');
  });
});
