import { Prisma } from '@prisma/client';

/**
 * Models that use the `deletedAt` soft-delete column.
 *
 * Policy:
 * - Request-facing reads of these models must exclude deleted rows, either by
 *   going through `PrismaService.safe` or by adding `deletedAt: null` to the query.
 * - Automation that must still see deleted rows (auction sync, cleanup jobs,
 *   audit trails) uses the raw client and documents why at the call site.
 */
export const SOFT_DELETE_MODELS = new Set([
  'Dealer',
  'Broker',
  'Customer',
  'Vehicle',
  'AuctionAccount',
]);

export function softDeleteWhere(existing?: Record<string, unknown>): Record<string, unknown> {
  if (!existing) {
    return { deletedAt: null };
  }

  if (existing['deletedAt'] !== undefined) {
    return existing;
  }

  return { ...existing, deletedAt: null };
}

export function applySoftDeleteFilter<T extends { where?: Record<string, unknown> }>(
  model: string,
  args: T,
): T {
  if (!SOFT_DELETE_MODELS.has(model)) {
    return args;
  }

  return { ...args, where: softDeleteWhere(args.where) };
}

export function createSoftDeleteReadExtension() {
  const wrap =
    () =>
    async ({ model, args, query }: any) => {
      return query(applySoftDeleteFilter(model, args));
    };

  return Prisma.defineExtension({
    query: {
      $allModels: {
        findFirst: wrap(),
        findFirstOrThrow: wrap(),
        findUnique: wrap(),
        findUniqueOrThrow: wrap(),
        findMany: wrap(),
        count: wrap(),
        aggregate: wrap(),
        groupBy: wrap(),
      } as any,
    },
  });
}
