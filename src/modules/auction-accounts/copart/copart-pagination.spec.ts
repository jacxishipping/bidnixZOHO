/**
 * @jest-environment jsdom
 */
import {
  advanceCopartPagination,
  shouldContinueCopartPagination,
} from './copart-pagination';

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

const paginationSnapshot = (values: Record<string, string>[] = []) =>
  ({ rows: values.map((rowValues) => ({ values: rowValues })), rowCount: 40 }) as never;

describe('advanceCopartPagination', () => {
  const offsetParentDescriptor = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'offsetParent',
  );

  afterEach(() => {
    document.body.innerHTML = '';
    if (offsetParentDescriptor) {
      Object.defineProperty(HTMLElement.prototype, 'offsetParent', offsetParentDescriptor);
    }
  });

  const setup = (html: string, wait: () => Promise<void> = async () => undefined) => {
    document.body.innerHTML = `<table><tbody><tr><td>row</td></tr></tbody></table>${html}`;
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
      configurable: true,
      get: () => document.body,
    });
    const click = jest.fn();
    document.querySelector('button.next')?.addEventListener('click', click);
    const page = {
      evaluate: async (fn: (arg: unknown) => unknown, arg: unknown) => fn(arg),
      waitForFunction: jest.fn(
        async (
          fn: (start: string | null, signature: string) => boolean,
          _options: unknown,
          start: string | null,
          signature: string,
        ) => {
          await wait();
          return fn(start, signature);
        },
      ),
    };
    return { page, click };
  };

  it('clicks the next control and resolves true once the page changed', async () => {
    const { page, click } = setup('<button class="next">Next</button>');

    await expect(advanceCopartPagination(page, paginationSnapshot([{ Lot: '1' }]))).resolves.toBe(
      true,
    );
    expect(click).toHaveBeenCalledTimes(1);
    expect(page.waitForFunction).toHaveBeenCalledTimes(1);
  });

  it('returns false when there is no next control', async () => {
    const { page } = setup('');

    await expect(advanceCopartPagination(page, paginationSnapshot())).resolves.toBe(false);
    expect(page.waitForFunction).not.toHaveBeenCalled();
  });

  it('returns false when the next control is disabled', async () => {
    const { page, click } = setup('<button class="next disabled">Next</button>');

    await expect(advanceCopartPagination(page, paginationSnapshot())).resolves.toBe(false);
    expect(click).not.toHaveBeenCalled();
  });

  it('returns false when the page never finishes loading', async () => {
    const { page } = setup('<button class="next">Next</button>', async () => {
      throw new Error('timeout');
    });

    await expect(advanceCopartPagination(page, paginationSnapshot())).resolves.toBe(false);
  });
});
