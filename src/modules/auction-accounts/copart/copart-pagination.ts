import type { CopartPageSnapshot } from '../auction-accounts.service';

const COPART_PAGINATED_PAGE_KEYS = new Set(['my-bids', 'lots-won', 'sale-list']);

export function shouldContinueCopartPagination(
  targetKey: string,
  snapshot: CopartPageSnapshot,
  collectedRowCount: number,
): boolean {
  return (
    COPART_PAGINATED_PAGE_KEYS.has(targetKey) &&
    snapshot.rows.length > 0 &&
    snapshot.rowCount > collectedRowCount
  );
}
