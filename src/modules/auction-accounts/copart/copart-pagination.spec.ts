import { shouldContinueCopartPagination } from './copart-pagination';

const snapshot = (rows: number, rowCount: number) =>
  ({ rows: Array.from({ length: rows }, () => ({})), rowCount }) as never;

describe('shouldContinueCopartPagination', () => {
  it('continues on paginated pages while more rows remain', () => {
    expect(shouldContinueCopartPagination('my-bids', snapshot(10, 40), 10)).toBe(true);
    expect(shouldContinueCopartPagination('lots-won', snapshot(10, 40), 10)).toBe(true);
    expect(shouldContinueCopartPagination('sale-list', snapshot(10, 40), 10)).toBe(true);
  });

  it('stops when the page is not paginated, empty, or fully collected', () => {
    expect(shouldContinueCopartPagination('todays-auctions', snapshot(10, 40), 10)).toBe(false);
    expect(shouldContinueCopartPagination('my-bids', snapshot(0, 40), 10)).toBe(false);
    expect(shouldContinueCopartPagination('my-bids', snapshot(10, 10), 10)).toBe(false);
  });
});
