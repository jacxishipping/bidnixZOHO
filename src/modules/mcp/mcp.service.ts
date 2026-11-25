import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { BidStatus, InvoiceStatus } from '@prisma/client';

import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { PrismaService } from '../../database/prisma.service';
import { AiInsightsService } from '../ai-insights/ai-insights.service';
import {
  calculateCopartLandedCost,
  type CopartPaymentMethod,
} from '../ai-insights/copart-fee-calculator';
import { estimateVehicleValuation } from '../ai-insights/vehicle-valuation';
import { VinDecoderService } from '../ai-insights/vin-decoder.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { AuctionAccountsService } from '../auction-accounts/auction-accounts.service';
import { CopartSessionService } from '../auction-accounts/copart-session.service';
import { BidsService } from '../bids/bids.service';
import { InvoicesService } from '../invoices/invoices.service';
import { PaymentsService } from '../payments/payments.service';
import { VehiclesService } from '../vehicles/vehicles.service';

export interface McpJsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpJsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

interface McpToolDefinition {
  name: string;
  description: string;
  allowedRoles?: Role[];
  inputSchema: Record<string, unknown>;
}

const MCP_PROTOCOL_VERSION = '2024-11-05';

const ALL_TOOLS: McpToolDefinition[] = [
  {
    name: 'search_copart_lots',
    description: 'Search public Copart inventory by keyword, make, model, or lot number.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search term (e.g. "2022 Toyota Camry" or lot #)' },
        limit: { type: 'number', description: 'Max results to return (1-25)', default: 10 },
      },
      required: ['query'],
    },
  },
  {
    name: 'decode_vin',
    description:
      'Decode a 17-character VIN via free NHTSA vPIC and optionally check NHTSA open safety recalls.',
    inputSchema: {
      type: 'object',
      properties: {
        vin: { type: 'string', description: '17-character VIN' },
        includeRecalls: { type: 'boolean', default: true },
      },
      required: ['vin'],
    },
  },
  {
    name: 'estimate_landed_cost',
    description:
      'Calculate Copart buyer/virtual/gate/title fees, total landed cost, and optional salvage market valuation.',
    inputSchema: {
      type: 'object',
      properties: {
        bidAmount: { type: 'number', description: 'Target hammer bid in USD' },
        paymentMethod: { type: 'string', enum: ['secured', 'unsecured'], default: 'secured' },
        shippingEstimate: { type: 'number', default: 650 },
        brokerFee: { type: 'number', default: 250 },
        exportFee: { type: 'number', default: 0 },
        year: { type: 'number' },
        odometer: { type: 'string' },
        damage: { type: 'string' },
        titleCode: { type: 'string' },
        estimatedRetailValue: { type: 'number' },
      },
      required: ['bidAmount'],
    },
  },
  {
    name: 'get_ai_lot_review',
    description:
      'Run AI lot risk review, scrape quality audit, and valuation on a tracked vehicle ID.',
    inputSchema: {
      type: 'object',
      properties: {
        vehicleId: { type: 'string', description: 'UUID of the tracked vehicle' },
      },
      required: ['vehicleId'],
    },
  },
  {
    name: 'list_pending_customer_bids',
    description: 'List pending customer bid requests within the caller workspace.',
    allowedRoles: [Role.ADMIN, Role.DEALER, Role.BROKER],
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', default: 20 },
        offset: { type: 'number', default: 0 },
      },
    },
  },
  {
    name: 'approve_or_reject_bid',
    description:
      'Approve or reject a pending customer bid request (approving automatically enqueues the Copart bid job).',
    allowedRoles: [Role.ADMIN, Role.BROKER],
    inputSchema: {
      type: 'object',
      properties: {
        bidId: { type: 'string', description: 'UUID of the pending bid' },
        approved: { type: 'boolean', description: 'true to approve and enqueue, false to reject' },
        reason: { type: 'string', description: 'Optional rejection reason' },
      },
      required: ['bidId', 'approved'],
    },
  },
  {
    name: 'check_live_auction_calendar',
    description:
      'Check today and upcoming Copart live auction lanes for an accessible auction account.',
    inputSchema: {
      type: 'object',
      properties: {
        accountId: {
          type: 'string',
          description: 'Optional auction account UUID (defaults to first active Copart account)',
        },
        refresh: { type: 'boolean', default: false },
      },
    },
  },
  {
    name: 'list_unpaid_invoices',
    description: 'List issued, partially paid, or overdue invoices visible to the caller.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', default: 25 },
        offset: { type: 'number', default: 0 },
      },
    },
  },
  {
    name: 'get_customer_balance',
    description: 'Summarize total invoiced, posted payments, and balance due for a customer.',
    allowedRoles: [Role.ADMIN, Role.DEALER, Role.BROKER, Role.CUSTOMER],
    inputSchema: {
      type: 'object',
      properties: {
        customerId: { type: 'string', description: 'UUID of the customer' },
      },
      required: ['customerId'],
    },
  },
  {
    name: 'summarize_dealer_revenue',
    description:
      'Summarize dealer dashboard KPIs, total invoiced revenue, collected payments, and receivables.',
    allowedRoles: [Role.ADMIN, Role.DEALER],
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
];

@Injectable()
export class McpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vehiclesService: VehiclesService,
    private readonly vinDecoderService: VinDecoderService,
    private readonly aiInsightsService: AiInsightsService,
    private readonly bidsService: BidsService,
    private readonly invoicesService: InvoicesService,
    private readonly paymentsService: PaymentsService,
    private readonly analyticsService: AnalyticsService,
    private readonly auctionAccountsService: AuctionAccountsService,
    private readonly copartSessionService: CopartSessionService,
  ) {}

  getToolsForActor(actor: AuthUser) {
    return ALL_TOOLS.filter(
      (tool) => !tool.allowedRoles || tool.allowedRoles.includes(actor.role),
    ).map(({ allowedRoles: _ignored, ...tool }) => tool);
  }

  getServerInfo(actor: AuthUser) {
    const tools = this.getToolsForActor(actor);
    return {
      name: 'bidnix-mcp',
      version: '1.0.0',
      protocolVersion: MCP_PROTOCOL_VERSION,
      transport: 'streamable-http',
      endpoint: '/api/mcp',
      actorRole: actor.role,
      toolCount: tools.length,
      tools: tools.map((tool) => tool.name),
    };
  }

  async handleRpc(request: McpJsonRpcRequest, actor: AuthUser): Promise<McpJsonRpcResponse | null> {
    const id = request.id ?? null;

    if (!request || request.jsonrpc !== '2.0' || typeof request.method !== 'string') {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
      };
    }

    if (request.method === 'notifications/initialized') {
      return null;
    }

    if (request.method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (request.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: {
            name: 'bidnix-mcp',
            version: '1.0.0',
          },
        },
      };
    }

    if (request.method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: this.getToolsForActor(actor),
        },
      };
    }

    if (request.method === 'tools/call') {
      const toolName = typeof request.params?.name === 'string' ? request.params.name : '';
      const args =
        request.params?.arguments && typeof request.params.arguments === 'object'
          ? (request.params.arguments as Record<string, unknown>)
          : {};

      const definition = ALL_TOOLS.find((tool) => tool.name === toolName);
      if (!definition) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Unknown MCP tool: ${toolName}` },
        };
      }

      if (definition.allowedRoles && !definition.allowedRoles.includes(actor.role)) {
        return {
          jsonrpc: '2.0',
          id,
          error: {
            code: -32003,
            message: `Role '${actor.role}' is not permitted to invoke tool '${toolName}'`,
          },
        };
      }

      try {
        const data = await this.executeTool(toolName, args, actor);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
            structuredContent: data,
          },
        };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Tool execution failed';
        return {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: message }],
          },
        };
      }
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Unsupported MCP method: ${request.method}` },
    };
  }

  private async executeTool(
    toolName: string,
    args: Record<string, unknown>,
    actor: AuthUser,
  ): Promise<unknown> {
    switch (toolName) {
      case 'search_copart_lots': {
        const query = typeof args.query === 'string' ? args.query.trim() : '';
        if (!query) throw new BadRequestException('query is required');
        const limit = typeof args.limit === 'number' ? Math.min(25, Math.max(1, args.limit)) : 10;
        return this.vehiclesService.searchPublicCopartInventory(query, limit);
      }

      case 'decode_vin': {
        const vin = typeof args.vin === 'string' ? args.vin : '';
        const includeRecalls = args.includeRecalls !== false;
        if (!includeRecalls) {
          return this.vinDecoderService.decodeVin(vin);
        }
        return this.vinDecoderService.getSafetyRecallsByVin(vin);
      }

      case 'estimate_landed_cost': {
        const bidAmount = Number(args.bidAmount ?? 0);
        const paymentMethod: CopartPaymentMethod =
          args.paymentMethod === 'unsecured' ? 'unsecured' : 'secured';
        const shippingEstimate = Number(args.shippingEstimate ?? 650);
        const brokerFee = Number(args.brokerFee ?? 250);
        const exportFee = Number(args.exportFee ?? 0);

        const landedCost = calculateCopartLandedCost({
          bidAmount,
          paymentMethod,
          shippingEstimate,
          brokerFee,
          exportFee,
        });

        const hasValuationInputs =
          args.year !== undefined ||
          args.damage !== undefined ||
          args.titleCode !== undefined ||
          args.estimatedRetailValue !== undefined;

        const valuation = hasValuationInputs
          ? estimateVehicleValuation({
              year: typeof args.year === 'number' ? args.year : undefined,
              odometer: typeof args.odometer === 'string' ? args.odometer : undefined,
              damage: typeof args.damage === 'string' ? args.damage : undefined,
              titleCode: typeof args.titleCode === 'string' ? args.titleCode : undefined,
              estimatedRetailValue:
                typeof args.estimatedRetailValue === 'number'
                  ? args.estimatedRetailValue
                  : undefined,
              shippingEstimate,
              brokerFee,
              exportFee,
              paymentMethod,
            })
          : undefined;

        return { landedCost, ...(valuation ? { valuation } : {}) };
      }

      case 'get_ai_lot_review': {
        const vehicleId = typeof args.vehicleId === 'string' ? args.vehicleId.trim() : '';
        if (!vehicleId) throw new BadRequestException('vehicleId is required');
        const vehicle = await this.vehiclesService.findOneDetailed(vehicleId, actor);
        const [review, audit] = await Promise.all([
          this.aiInsightsService.reviewLot(vehicle),
          Promise.resolve(this.aiInsightsService.auditScrape(vehicle)),
        ]);
        const valuation = estimateVehicleValuation({
          year: vehicle.year,
          make: vehicle.make,
          model: vehicle.model,
          odometer: vehicle.odometer,
          damage: vehicle.damage,
          titleCode: vehicle.titleCode,
          estimatedRetailValue:
            vehicle.estimatedValue != null ? Number(vehicle.estimatedValue) : null,
        });
        return { vehicleId: vehicle.id, lotNumber: vehicle.lotNumber, review, audit, valuation };
      }

      case 'list_pending_customer_bids': {
        const limit = typeof args.limit === 'number' ? Math.min(100, Math.max(1, args.limit)) : 20;
        const offset = typeof args.offset === 'number' ? Math.max(0, args.offset) : 0;
        return this.bidsService.findAll({ status: BidStatus.pending, limit, offset }, actor);
      }

      case 'approve_or_reject_bid': {
        if (actor.role !== Role.ADMIN && actor.role !== Role.BROKER) {
          throw new ForbiddenException('Only brokers or admins can review customer bid requests');
        }
        const bidId = typeof args.bidId === 'string' ? args.bidId.trim() : '';
        const approved = Boolean(args.approved);
        const reason = typeof args.reason === 'string' ? args.reason : undefined;
        if (!bidId) throw new BadRequestException('bidId is required');
        return this.bidsService.approveCustomerRequest(bidId, { approved, reason }, actor);
      }

      case 'check_live_auction_calendar': {
        let accountId = typeof args.accountId === 'string' ? args.accountId.trim() : '';
        if (!accountId) {
          const accounts = await this.auctionAccountsService.findAll(
            { limit: 20, offset: 0 },
            actor,
          );
          const copartAccount = accounts.data.find((acc) => acc.platform === 'copart');
          if (!copartAccount) {
            throw new BadRequestException('No accessible Copart auction account found');
          }
          accountId = copartAccount.id;
        }

        const refresh = args.refresh === true;
        if (!refresh) {
          const cached = await this.auctionAccountsService.getCachedAuctionCalendar(
            accountId,
            actor,
          );
          if (cached) return cached;
        }
        return this.copartSessionService.scrapeAuctionCalendar(accountId, actor);
      }

      case 'list_unpaid_invoices': {
        const limit = typeof args.limit === 'number' ? Math.min(100, Math.max(1, args.limit)) : 25;
        const offset = typeof args.offset === 'number' ? Math.max(0, args.offset) : 0;
        const all = await this.invoicesService.findAll({ limit: 100, offset: 0 }, actor);
        const unpaidStatuses = new Set<InvoiceStatus>([
          InvoiceStatus.issued,
          InvoiceStatus.partially_paid,
          InvoiceStatus.overdue,
        ]);
        const filtered = all.data.filter((inv) => unpaidStatuses.has(inv.status));
        return {
          total: filtered.length,
          data: filtered.slice(offset, offset + limit),
        };
      }

      case 'get_customer_balance': {
        const customerId = typeof args.customerId === 'string' ? args.customerId.trim() : '';
        if (!customerId) throw new BadRequestException('customerId is required');
        const [invoices, payments] = await Promise.all([
          this.invoicesService.findAll({ customerId, limit: 100, offset: 0 }, actor),
          this.paymentsService.findAll({ customerId, limit: 100, offset: 0 }, actor),
        ]);

        const activeInvoices = invoices.data.filter(
          (inv) => inv.status !== InvoiceStatus.cancelled,
        );
        const totalInvoiced = activeInvoices.reduce((sum, inv) => sum + Number(inv.total), 0);
        const totalPaid = payments.data
          .filter((payment) => payment.status === 'posted')
          .reduce((sum, payment) => sum + Number(payment.amount), 0);
        const balanceDue = Math.max(0, Math.round((totalInvoiced - totalPaid) * 100) / 100);

        return {
          customerId,
          invoiceCount: activeInvoices.length,
          totalInvoiced: Math.round(totalInvoiced * 100) / 100,
          totalPaid: Math.round(totalPaid * 100) / 100,
          balanceDue,
        };
      }

      case 'summarize_dealer_revenue': {
        const [dashboard, invoices, payments] = await Promise.all([
          this.analyticsService.getDashboard(actor),
          this.invoicesService.findAll({ limit: 250, offset: 0 }, actor),
          this.paymentsService.findAll({ limit: 250, offset: 0 }, actor),
        ]);

        const activeInvoices = invoices.data.filter(
          (inv) => inv.status !== InvoiceStatus.cancelled,
        );
        const totalInvoiced = activeInvoices.reduce((sum, inv) => sum + Number(inv.total), 0);
        const totalCollected = payments.data
          .filter((payment) => payment.status === 'posted')
          .reduce((sum, payment) => sum + Number(payment.amount), 0);
        const overdueCount = activeInvoices.filter(
          (inv) => inv.status === InvoiceStatus.overdue,
        ).length;

        return {
          overview: dashboard.overview,
          winsVsLosses: dashboard.charts.winsVsLosses,
          revenue: {
            invoiceCount: activeInvoices.length,
            overdueCount,
            totalInvoiced: Math.round(totalInvoiced * 100) / 100,
            totalCollected: Math.round(totalCollected * 100) / 100,
            outstandingReceivables: Math.max(
              0,
              Math.round((totalInvoiced - totalCollected) * 100) / 100,
            ),
          },
        };
      }

      default:
        throw new BadRequestException(`Unsupported tool: ${toolName}`);
    }
  }
}
