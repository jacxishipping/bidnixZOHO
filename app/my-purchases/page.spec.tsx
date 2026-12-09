import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MyPurchasesPage from './page';
import type { PaginatedResponse, Purchase } from '@/shared/types';

const mockUseGet = jest.fn();

jest.mock('@/hooks/useApi', () => ({
  useGet: (...args: unknown[]) => mockUseGet(...args),
}));

jest.mock('@/components/layout/app-shell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

function makePurchase(overrides: Partial<Purchase> = {}): Purchase {
  return {
    id: 'purchase-1',
    vehicleId: 'vehicle-1',
    totalCost: 18000,
    createdAt: '2026-01-10T09:00:00.000Z',
    ...overrides,
  } as Purchase;
}

function makeResponse(data: Purchase[], total = data.length): PaginatedResponse<Purchase> {
  return { data, total, limit: 10, offset: 0 };
}

function mockResult(result: {
  data?: PaginatedResponse<Purchase> | null;
  loading?: boolean;
  error?: string | null;
}) {
  mockUseGet.mockReturnValue({
    data: result.data ?? null,
    loading: result.loading ?? false,
    error: result.error ?? null,
  });
}

describe('MyPurchasesPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('requests the first page of purchases', () => {
    mockResult({ data: makeResponse([]) });

    render(<MyPurchasesPage />);

    expect(mockUseGet).toHaveBeenCalledWith('/purchases/my?limit=10&offset=0');
  });

  it('renders the table headers', () => {
    mockResult({ data: makeResponse([]) });

    render(<MyPurchasesPage />);

    for (const header of ['Vehicle', 'Price', 'Date']) {
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
  });

  it('formats the price and date of each purchase', () => {
    mockResult({
      data: makeResponse([
        makePurchase({
          vehicleId: 'vehicle-xyz',
          totalCost: 9250.5,
          createdAt: '2026-03-05T18:45:00.000Z',
        }),
      ]),
    });

    render(<MyPurchasesPage />);

    expect(screen.getByText('vehicle-xyz')).toBeInTheDocument();
    expect(screen.getByText('$9,250.50')).toBeInTheDocument();
    expect(
      screen.getByText(new Date('2026-03-05T18:45:00.000Z').toLocaleDateString('en-US')),
    ).toBeInTheDocument();
  });

  it('renders one row per purchase', () => {
    mockResult({
      data: makeResponse([
        makePurchase({ id: 'p1' }),
        makePurchase({ id: 'p2' }),
        makePurchase({ id: 'p3' }),
      ]),
    });

    render(<MyPurchasesPage />);

    expect(screen.getAllByRole('row')).toHaveLength(4);
  });

  it('shows the empty message when there are no purchases', () => {
    mockResult({ data: makeResponse([]) });

    render(<MyPurchasesPage />);

    expect(screen.getByText('No purchases yet.')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });

  it('paginates forward and backward', async () => {
    const user = userEvent.setup();
    mockResult({ data: makeResponse([makePurchase()], 25) });

    const { container } = render(<MyPurchasesPage />);

    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    const previous = container.querySelector('.lucide-chevron-left')?.closest('button');
    expect(previous).toBeDisabled();

    await user.click(
      container.querySelector('.lucide-chevron-right')?.closest('button') as HTMLElement,
    );
    expect(mockUseGet).toHaveBeenLastCalledWith('/purchases/my?limit=10&offset=10');
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();

    await user.click(previous as HTMLElement);
    expect(mockUseGet).toHaveBeenLastCalledWith('/purchases/my?limit=10&offset=0');
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
  });

  it('disables next on the last page', async () => {
    const user = userEvent.setup();
    mockResult({ data: makeResponse([makePurchase()], 11) });

    const { container } = render(<MyPurchasesPage />);

    await user.click(
      container.querySelector('.lucide-chevron-right')?.closest('button') as HTMLElement,
    );

    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(container.querySelector('.lucide-chevron-right')?.closest('button')).toBeDisabled();
  });

  it('shows a skeleton while loading', () => {
    mockResult({ loading: true });

    render(<MyPurchasesPage />);

    expect(screen.queryByText('No purchases yet.')).not.toBeInTheDocument();
  });

  it('shows the API fallback on error', () => {
    mockResult({ error: 'Timeout' });

    render(<MyPurchasesPage />);

    expect(screen.getByText('Unable to load your purchases')).toBeInTheDocument();
    expect(screen.getByText('Timeout')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('hides the error while a retry is loading', () => {
    mockResult({ loading: true, error: 'Timeout' });

    render(<MyPurchasesPage />);

    expect(screen.queryByText('Unable to load your purchases')).not.toBeInTheDocument();
  });

  it('treats null data as an empty table', () => {
    mockResult({ data: null });

    render(<MyPurchasesPage />);

    expect(screen.getByText('No purchases yet.')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });
});
