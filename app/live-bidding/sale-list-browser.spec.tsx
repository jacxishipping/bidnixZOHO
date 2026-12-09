import { act, fireEvent, render, screen } from '@testing-library/react';

import { SaleListBrowser } from './sale-list-browser';

type QueryState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorInfo?: { status?: number } | null;
};

const mockUseGet = jest.fn();
const mockOnBack = jest.fn();

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string, deps?: unknown[]) => mockUseGet(url, deps),
}));

type Lot = {
  lotNumber: string;
  year: number | null;
  make: string | null;
  model: string | null;
  location: string | null;
  auctionDate: string | null;
  odometer: string | null;
  titleCode: string | null;
  damage: string | null;
  estimatedValue: number | null;
  currentBid: number | null;
  sourceUrl: string | null;
  imageUrl: string | null;
  auctionState: string | null;
  engineType: string | null;
  cylinders: string | null;
  vin: string | null;
  odometerDescription: string | null;
  saleName: string | null;
  autoGrade: string | null;
  saleLight: string | null;
  announcements: string | null;
  itemNumber: string | null;
  myBid: number | null;
  aiReview: {
    confidence: number;
    suggestedBidCeiling: number | null;
    signals: Array<{ severity: 'info' | 'warning' | 'high'; title: string }>;
  };
};

const baseLot: Lot = {
  lotNumber: '123456',
  year: 2020,
  make: 'Toyota',
  model: 'Camry',
  location: 'CA - Los Angeles',
  auctionDate: '2024-05-01',
  odometer: '45,000 mi',
  titleCode: 'CLEAN',
  damage: 'Front end',
  estimatedValue: 12345,
  currentBid: 4200,
  sourceUrl: null,
  imageUrl: 'https://example.com/lot.jpg',
  auctionState: 'live-now',
  engineType: null,
  cylinders: null,
  vin: null,
  odometerDescription: null,
  saleName: null,
  autoGrade: null,
  saleLight: null,
  announcements: null,
  itemNumber: 'ITEM-1',
  myBid: null,
  aiReview: { confidence: 0.9, suggestedBidCeiling: null, signals: [] },
};

let mockState: QueryState<{
  details: { title: string; lane: string | null; start_time: string | null };
  lots: Lot[];
}>;

const renderBrowser = () =>
  render(
    <SaleListBrowser
      accountId="acct-1"
      viewListUrl="https://www.copart.com/saleList?x=1"
      laneName="Lane A"
      yardNumber="42"
      onBack={mockOnBack}
    />,
  );

beforeEach(() => {
  mockUseGet.mockReset();
  mockOnBack.mockReset();
  mockState = { data: null, loading: false, error: null, errorInfo: null };
  mockUseGet.mockImplementation(() => mockState);
});

describe('SaleListBrowser', () => {
  it('falls back to the yard and lane in the header and calls onBack', () => {
    renderBrowser();

    expect(screen.getByRole('heading', { name: '42 - Lane A' })).toBeInTheDocument();
    expect(screen.getByText('Loading...')).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith(
      '/auction-accounts/acct-1/copart-sale-list?url=https%3A%2F%2Fwww.copart.com%2FsaleList%3Fx%3D1&attempt=0',
      [0],
    );

    fireEvent.click(screen.getByRole('button'));
    expect(mockOnBack).toHaveBeenCalled();
  });

  it('renders the sale details and lot table', () => {
    mockState = {
      data: {
        details: { title: 'Wednesday Sale', lane: 'A', start_time: '10:30 AM' },
        lots: [baseLot],
      },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderBrowser();

    expect(screen.getByRole('heading', { name: 'Wednesday Sale' })).toBeInTheDocument();
    expect(screen.getByText('Starts 10:30 AM')).toBeInTheDocument();
    expect(screen.getByText('1 Lots')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Images' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Est. Retail Value' })).toBeInTheDocument();
    expect(screen.getByAltText('123456 thumbnail')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '123456' })).toHaveAttribute(
      'href',
      '/vehicle-search/123456',
    );
    expect(screen.getByText('2020')).toBeInTheDocument();
    expect(screen.getByText('Toyota')).toBeInTheDocument();
    expect(screen.getByText('Camry')).toBeInTheDocument();
    expect(screen.getByText('ITEM-1')).toBeInTheDocument();
    expect(screen.getByText('CA - Los Angeles')).toBeInTheDocument();
    expect(screen.getByText('2024-05-01')).toBeInTheDocument();
    expect(screen.getByText('45,000 mi')).toBeInTheDocument();
    expect(screen.getByText('CLEAN')).toBeInTheDocument();
    expect(screen.getByText('Front end')).toBeInTheDocument();
    expect(screen.getByText('$12,345')).toBeInTheDocument();
    expect(screen.getByText('$4,200')).toBeInTheDocument();
  });

  it('renders placeholders for missing lot fields and a non-numeric lot href', () => {
    mockState = {
      data: {
        details: { title: '', lane: null, start_time: null },
        lots: [
          {
            ...baseLot,
            lotNumber: 'ABC',
            year: null,
            make: null,
            model: null,
            location: null,
            auctionDate: null,
            odometer: null,
            titleCode: null,
            damage: null,
            estimatedValue: null,
            currentBid: null,
            imageUrl: null,
            itemNumber: null,
          },
        ],
      },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderBrowser();

    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.getByText('No photo')).toBeInTheDocument();
    expect(screen.getAllByText('N/A')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'ABC' })).toHaveAttribute('href', '/vehicle-search');
    expect(screen.getByRole('heading', { name: '42 - Lane A' })).toBeInTheDocument();
  });

  it('summarizes AI risk and filters lots', () => {
    mockState = {
      data: {
        details: { title: 'Sale', lane: null, start_time: null },
        lots: [
          {
            ...baseLot,
            lotNumber: '111',
            aiReview: {
              confidence: 0.5,
              suggestedBidCeiling: null,
              signals: [{ severity: 'high', title: 'Salvage title' }],
            },
          },
          {
            ...baseLot,
            lotNumber: '222',
            aiReview: {
              confidence: 0.6,
              suggestedBidCeiling: null,
              signals: [{ severity: 'warning', title: 'Verify odometer' }],
            },
          },
          { ...baseLot, lotNumber: '333' },
        ],
      },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderBrowser();

    expect(screen.getByText('1 high risk')).toBeInTheDocument();
    expect(screen.getByText('1 verify')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'AI lot filters' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'High risk 1' }));
    expect(screen.getByRole('link', { name: '111' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '222' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '333' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Verify 1' }));
    expect(screen.getByRole('link', { name: '222' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '111' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'All 3' }));
    expect(screen.getAllByRole('row')).toHaveLength(4);
  });

  it('shows an empty message when an AI filter matches nothing', () => {
    mockState = {
      data: {
        details: { title: 'Sale', lane: null, start_time: null },
        lots: [baseLot],
      },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderBrowser();

    fireEvent.click(screen.getByRole('button', { name: 'High risk 0' }));
    expect(screen.getByText('No lots match this AI filter.')).toBeInTheDocument();
  });

  it('shows the loading state', () => {
    mockState = { data: null, loading: true, error: null, errorInfo: null };
    renderBrowser();

    expect(screen.getByText('Securely extracting lots from Copart...')).toBeInTheDocument();
  });

  it('shows an empty state when no lots are returned', () => {
    mockState = {
      data: { details: { title: 'Sale', lane: null, start_time: null }, lots: [] },
      loading: false,
      error: null,
      errorInfo: null,
    };
    renderBrowser();

    expect(screen.getByText('No lots were found for this auction.')).toBeInTheDocument();
  });

  it('shows an extraction error and retries manually', () => {
    mockState = {
      data: null,
      loading: false,
      error: 'Extraction failed',
      errorInfo: { status: 500 },
    };
    renderBrowser();

    expect(screen.getByText('Unable to load sale list')).toBeInTheDocument();
    expect(screen.getByText('Extraction failed')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry extraction' }));
    expect(mockUseGet).toHaveBeenLastCalledWith(
      '/auction-accounts/acct-1/copart-sale-list?url=https%3A%2F%2Fwww.copart.com%2FsaleList%3Fx%3D1&attempt=1',
      [1],
    );
  });

  it('automatically retries a temporary outage up to three times', () => {
    jest.useFakeTimers();
    mockState = {
      data: null,
      loading: false,
      error: 'Busy',
      errorInfo: { status: 503 },
    };
    const { unmount } = renderBrowser();

    try {
      expect(
        screen.getByText(
          'Copart vehicle extraction is temporarily busy. Retrying automatically (0/3).',
        ),
      ).toBeInTheDocument();

      for (const attempt of [1, 2, 3]) {
        act(() => {
          jest.advanceTimersByTime(5000);
        });
        expect(mockUseGet).toHaveBeenLastCalledWith(expect.stringContaining(`attempt=${attempt}`), [
          attempt,
        ]);
      }

      const callsAfterCap = mockUseGet.mock.calls.length;
      act(() => {
        jest.advanceTimersByTime(5000);
      });
      expect(mockUseGet.mock.calls.length).toBe(callsAfterCap);
    } finally {
      unmount();
      jest.useRealTimers();
    }
  });
});
