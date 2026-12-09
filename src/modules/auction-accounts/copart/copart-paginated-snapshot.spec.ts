import { extractPaginatedPageSnapshot } from './copart-paginated-snapshot';

jest.mock('./copart-delay', () => ({ randomDelay: jest.fn().mockResolvedValue(undefined) }));
jest.mock('./copart-page-extraction', () => ({ extractSinglePageSnapshot: jest.fn() }));
jest.mock('./copart-pagination', () => ({
  shouldContinueCopartPagination: jest.fn(),
  advanceCopartPagination: jest.fn(),
}));

const { extractSinglePageSnapshot } = jest.requireMock('./copart-page-extraction') as {
  extractSinglePageSnapshot: jest.Mock;
};
const { shouldContinueCopartPagination, advanceCopartPagination } = jest.requireMock(
  './copart-pagination',
) as { shouldContinueCopartPagination: jest.Mock; advanceCopartPagination: jest.Mock };

const target = { key: 'inventory', label: 'Inventory', url: 'https://copart.test/inventory' };

function snapshot(overrides: Record<string, unknown> = {}) {
  return {
    key: 'inventory',
    label: 'Inventory',
    url: 'https://copart.test/inventory?page=1',
    headers: ['Lot', 'Price'],
    rows: [{ values: ['1', '$100'] }],
    rowCount: 1,
    emptyMessage: null,
    ...overrides,
  };
}

function createContext() {
  return { logger: { warn: jest.fn() } };
}

describe('extractPaginatedPageSnapshot', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns the first page when pagination should stop', async () => {
    extractSinglePageSnapshot.mockResolvedValue(snapshot());
    shouldContinueCopartPagination.mockReturnValue(false);
    const context = createContext();

    const result = await extractPaginatedPageSnapshot(context, {} as never, target as never);

    expect(result.rows).toEqual([{ values: ['1', '$100'] }]);
    expect(result.rowCount).toBe(1);
    expect(advanceCopartPagination).not.toHaveBeenCalled();
    expect(context.logger.warn).not.toHaveBeenCalled();
  });

  it('merges rows across pages and deduplicates repeated rows', async () => {
    extractSinglePageSnapshot
      .mockResolvedValueOnce(snapshot({ headers: ['Lot'], rows: [{ values: ['1', '$100'] }] }))
      .mockResolvedValueOnce(
        snapshot({
          headers: ['Lot', 'Price', 'Date'],
          url: 'https://copart.test/inventory?page=2',
          rows: [{ values: ['1', '$100'] }, { values: ['2', '$200'] }],
          rowCount: 2,
        }),
      );
    shouldContinueCopartPagination.mockReturnValueOnce(true).mockReturnValueOnce(false);
    advanceCopartPagination.mockResolvedValue(true);
    const context = createContext();

    const result = await extractPaginatedPageSnapshot(context, {} as never, target as never);

    expect(result.rows).toEqual([{ values: ['1', '$100'] }, { values: ['2', '$200'] }]);
    expect(result.rowCount).toBe(2);
    expect(result.headers).toEqual(['Lot', 'Price', 'Date']);
    expect(result.url).toBe('https://copart.test/inventory?page=2');
  });

  it('warns and stops when pagination cannot advance', async () => {
    extractSinglePageSnapshot.mockResolvedValue(snapshot({ rowCount: 10 }));
    shouldContinueCopartPagination.mockReturnValue(true);
    advanceCopartPagination.mockResolvedValue(false);
    const context = createContext();

    const result = await extractPaginatedPageSnapshot(context, {} as never, target as never);

    expect(result.rows).toHaveLength(1);
    expect(context.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Stopped Copart pagination early for "inventory"'),
    );
  });

  it('warns at the safety cap and returns everything collected', async () => {
    extractSinglePageSnapshot.mockImplementation(async () =>
      snapshot({ rows: [{ values: [String(extractSinglePageSnapshot.mock.calls.length)] }] }),
    );
    shouldContinueCopartPagination.mockReturnValue(true);
    advanceCopartPagination.mockResolvedValue(true);
    const context = createContext();

    const result = await extractPaginatedPageSnapshot(context, {} as never, target as never);

    expect(extractSinglePageSnapshot).toHaveBeenCalledTimes(25);
    expect(result.rows).toHaveLength(25);
    expect(context.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Reached Copart pagination safety cap for "inventory"'),
    );
  });

  it('keeps an empty message only while no rows are collected', async () => {
    extractSinglePageSnapshot
      .mockResolvedValueOnce(snapshot({ rows: [], rowCount: 0, emptyMessage: 'No results' }))
      .mockResolvedValueOnce(snapshot({ rows: [], rowCount: 0, emptyMessage: null }));
    shouldContinueCopartPagination.mockReturnValueOnce(true).mockReturnValueOnce(false);
    advanceCopartPagination.mockResolvedValue(true);

    const result = await extractPaginatedPageSnapshot(
      createContext(),
      {} as never,
      target as never,
    );

    expect(result.rows).toEqual([]);
    expect(result.emptyMessage).toBe('No results');
  });
});
