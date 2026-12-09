import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MyBidsPage from './page';
import type { Bid, PaginatedResponse } from '@/shared/types';

const mockUseGet = jest.fn();

jest.mock('@/hooks/useApi', () => ({
  useGet: (...args: unknown[]) => mockUseGet(...args),
}));

jest.mock('@/components/layout/app-shell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

function makeBid(overrides: Partial<Bid> = {}): Bid {
  return {
    id: 'bid-1',
    vehicleId: 'vehicle-1',
    amount: 5000,
    status: 'pending',
    createdAt: '2026-01-15T12:00:00.000Z',
    ...overrides,
  } as Bid;
}

function makeResponse(data: Bid[], total = data.length): PaginatedResponse<Bid> {
  return { data, total, limit: 10, offset: 0 };
}

function mockResult(result: {
  data?: PaginatedResponse<Bid> | null;
  loading?: boolean;
  error?: string | null;
}) {
  mockUseGet.mockReturnValue({
    data: result.data ?? null,
    loading: result.loading ?? false,
    error: result.error ?? null,
  });
}

describe('MyBidsPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('requests the first page of bids', () => {
    mockResult({ data: makeResponse([]) });

    render(<MyBidsPage />);

    expect(mockUseGet).toHaveBeenCalledWith('/bids/my?limit=10&offset=0');
  });

  it('renders the table headers', () => {
    mockResult({ data: makeResponse([]) });

    render(<MyBidsPage />);

    for (const header of ['Amount', 'Vehicle', 'Status', 'Date']) {
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
  });

  it('formats each bid row', () => {
    mockResult({
      data: makeResponse([
        makeBid({
          id: 'bid-1',
          vehicleId: 'vehicle-abc',
          amount: 12345.5,
          status: 'submitted',
          createdAt: '2026-02-20T15:30:00.000Z',
        }),
      ]),
    });

    render(<MyBidsPage />);

    expect(screen.getByText('$12,345.50')).toBeInTheDocument();
    expect(screen.getByText('vehicle-abc')).toBeInTheDocument();
    expect(screen.getByText('submitted')).toBeInTheDocument();
    expect(
      screen.getByText(new Date('2026-02-20T15:30:00.000Z').toLocaleDateString('en-US')),
    ).toBeInTheDocument();
  });

  it('renders one row per bid', () => {
    mockResult({
      data: makeResponse([
        makeBid({ id: 'bid-1' }),
        makeBid({ id: 'bid-2', status: 'won' }),
        makeBid({ id: 'bid-3', status: 'outbid' }),
      ]),
    });

    render(<MyBidsPage />);

    expect(screen.getAllByRole('row')).toHaveLength(4);
  });

  it('shows the empty message when there are no bids', () => {
    mockResult({ data: makeResponse([]) });

    render(<MyBidsPage />);

    expect(screen.getByText('You have no bids yet.')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });

  it('paginates forward and backward', async () => {
    const user = userEvent.setup();
    mockResult({ data: makeResponse([makeBid()], 25) });

    const { container } = render(<MyBidsPage />);

    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    const previous = container.querySelector('.lucide-chevron-left')?.closest('button');
    const next = container.querySelector('.lucide-chevron-right')?.closest('button');
    expect(previous).toBeDisabled();

    await user.click(next as HTMLElement);
    expect(mockUseGet).toHaveBeenLastCalledWith('/bids/my?limit=10&offset=10');
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();

    await user.click(previous as HTMLElement);
    expect(mockUseGet).toHaveBeenLastCalledWith('/bids/my?limit=10&offset=0');
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
  });

  it('disables next on the last page', async () => {
    const user = userEvent.setup();
    mockResult({ data: makeResponse([makeBid()], 15) });

    const { container } = render(<MyBidsPage />);

    await user.click(
      container.querySelector('.lucide-chevron-right')?.closest('button') as HTMLElement,
    );

    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(container.querySelector('.lucide-chevron-right')?.closest('button')).toBeDisabled();
  });

  it('shows a skeleton while loading', () => {
    mockResult({ loading: true });

    render(<MyBidsPage />);

    expect(screen.queryByText('You have no bids yet.')).not.toBeInTheDocument();
  });

  it('shows the API fallback on error', () => {
    mockResult({ error: 'Network down' });

    render(<MyBidsPage />);

    expect(screen.getByText('Unable to load your bids')).toBeInTheDocument();
    expect(screen.getByText('Network down')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('hides the error while a retry is loading', () => {
    mockResult({ loading: true, error: 'Network down' });

    render(<MyBidsPage />);

    expect(screen.queryByText('Unable to load your bids')).not.toBeInTheDocument();
  });

  it('treats null data as an empty table', () => {
    mockResult({ data: null });

    render(<MyBidsPage />);

    expect(screen.getByText('You have no bids yet.')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });
});
