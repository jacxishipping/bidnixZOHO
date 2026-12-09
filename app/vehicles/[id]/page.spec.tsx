import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import VehicleDetailPage from './page';

type QueryState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorInfo?: { status: number } | null;
};

const mockUseGet = jest.fn();
const mockShowToast = jest.fn();
const mockNotFound = jest.fn();
const mockPost = jest.fn();
const mockFetch = jest.fn();

let mockVehicleState: QueryState<Record<string, unknown>>;
let mockLotReviewState: QueryState<Record<string, unknown>>;
let mockScrapeAuditState: QueryState<Record<string, unknown>>;
let mockChecklistState: QueryState<Record<string, unknown>>;
let mockUser: { role: string } | null;

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('next/navigation', () => ({
  notFound: (...args: unknown[]) => mockNotFound(...args),
}));

jest.mock('@/components/shared/page-header', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    PageHeader: ({ title, description }: { title: string; description?: string }) =>
      React.createElement(
        'div',
        null,
        React.createElement('h1', null, title),
        description ? React.createElement('p', null, description) : null,
      ),
  };
});

jest.mock('@/components/shared/page-skeleton', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    PageSkeleton: () => React.createElement('div', { 'data-testid': 'page-skeleton' }),
  };
});

jest.mock('@/components/shared/api-fallback', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    ApiFallback: ({ title, message }: { title: string; message?: string }) =>
      React.createElement(
        'div',
        { 'data-testid': 'api-fallback' },
        message ? `${title}: ${message}` : title,
      ),
  };
});

jest.mock('@/components/shared/fullscreen-image-gallery', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    FullscreenImageGallery: ({ images }: { images: string[] }) =>
      React.createElement('div', { 'data-testid': 'gallery' }, images.join('|')),
  };
});

jest.mock('@/components/shared/landed-cost-calculator', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    LandedCostCalculator: ({ initialBid }: { initialBid: number }) =>
      React.createElement('div', { 'data-testid': 'landed-cost' }, `bid:${initialBid}`),
  };
});

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string | null) => mockUseGet(url),
}));

jest.mock('@/lib/api', () => ({
  post: (...args: unknown[]) => mockPost(...args),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (
    selector: (state: { user: { role: string } | null; token: string | null }) => unknown,
  ) => selector({ user: mockUser, token: 'token' }),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const baseVehicle = () => ({
  id: 'vehicle-12345678',
  lotNumber: '55443322',
  platform: 'copart',
  status: 'won',
  year: 2020,
  make: 'Toyota',
  model: 'Camry',
  vin: '1HGCM82633A004352',
  location: 'Dallas, TX',
  titleCode: 'CLEAN',
  odometer: '58,000 mi',
  damage: 'Front end',
  auctionDate: '2026-02-10T15:00:00.000Z',
  description: 'Runs and drives.',
  imageUrl: 'https://img.example/1.jpg',
  imageUrls: ['https://img.example/1.jpg', 'https://img.example/2.jpg'],
  sourceUrl: 'https://copart.example.com/55443322',
  saleTitle: '2020 TOYOTA CAMRY',
  sellerName: 'State Farm',
  sellerHighlights: ['Insurance seller', 'Clean title'],
  estimatedValue: 18500,
  createdAt: '2026-02-11T10:00:00.000Z',
  updatedAt: '2026-02-12T10:00:00.000Z',
  auctionAccount: { id: 'acct-1', platform: 'copart' },
  auctionAccountId: 'acct-1',
  dealer: { name: 'Acme Motors' },
  dealerId: 'dealer-1',
  broker: { brokerCode: 'BR-1', user: { name: 'Bob Broker' } },
  brokerId: 'broker-1',
  customer: { customerCode: 'CU-1', user: { name: 'Cara Customer' } },
  customerId: 'customer-1',
  purchase: {
    finalPrice: 12000,
    fees: 800,
    totalCost: 12800,
    createdAt: '2026-02-15T10:00:00.000Z',
    invoice: {
      status: 'partially_paid',
      total: 13500,
      amountPaid: 5000,
      balanceDue: 8500,
      externalInvoiceNo: 'INV-9001',
      paymentsCount: 2,
      subtotal: 12800,
      fees: 700,
      dueAt: '2026-03-15T10:00:00.000Z',
    },
  },
  bids: [
    {
      id: 'bid-1',
      amount: 11500,
      status: 'won',
      createdAt: '2026-02-14T10:00:00.000Z',
      broker: { user: { name: 'Bob Broker' } },
    },
    {
      id: 'bid-2',
      amount: 11000,
      status: 'outbid',
      createdAt: '2026-02-13T10:00:00.000Z',
      broker: null,
    },
  ],
});

const lotReview = () => ({
  generatedAt: '2026-02-15T10:00:00.000Z',
  mode: 'deterministic-advisory',
  providerStatus: 'available',
  disclaimer: 'Advisory only, not an appraisal.',
  confidence: 78,
  suggestedBidCeiling: 15000,
  estimatedValue: 19000,
  acquisitionDelta: 1200,
  signals: [
    {
      severity: 'warning',
      title: 'Prior damage',
      detail: 'Front end damage reported.',
      sourceFields: ['damage'],
    },
  ],
  sourceFields: ['damage'],
  narrative: {
    summary: 'Solid unit for the mileage.',
    cautions: ['Verify the title brand'],
    nextSteps: ['Inspect the photo set'],
  },
});

const scrapeAudit = () => ({
  generatedAt: '2026-02-15T10:00:00.000Z',
  mode: 'deterministic-scrape-audit',
  score: 82,
  status: 'needs-review',
  recommendedAction: 'verify-fields',
  missingFields: ['vin'],
  issues: [
    {
      severity: 'high',
      code: 'missing_vin',
      detail: 'VIN was not captured.',
      sourceFields: ['vin'],
    },
  ],
  disclaimer: 'Audit disclaimer text.',
});

const checklist = () => ({
  generatedAt: '2026-02-15T10:00:00.000Z',
  mode: 'deterministic-pre-bid-checklist',
  status: 'review-needed',
  summary: 'Two checks need review before bidding.',
  checks: [
    {
      status: 'review',
      title: 'Broker assigned',
      detail: 'Confirm the broker can bid this lot.',
      sourceFields: ['brokerId'],
    },
  ],
  disclaimer: 'Checklist disclaimer text.',
});

// React resolves thenables that already carry a fulfilled status synchronously,
// which keeps the spec free of a Suspense boundary and act() retries.
const resolvedParams = (id: string) =>
  Object.assign(Promise.resolve({ id }), {
    status: 'fulfilled',
    value: { id },
  }) as unknown as Promise<{
    id: string;
  }>;

const renderPage = (id = 'vehicle-12345678') =>
  render(<VehicleDetailPage params={resolvedParams(id)} />);

beforeEach(() => {
  mockUseGet.mockReset();
  mockShowToast.mockReset();
  mockNotFound.mockReset();
  mockPost.mockReset();
  mockFetch.mockReset();
  mockUser = { role: 'admin' };

  mockVehicleState = { data: baseVehicle(), loading: false, error: null, errorInfo: null };
  mockLotReviewState = { data: null, loading: false, error: null, errorInfo: null };
  mockScrapeAuditState = { data: null, loading: false, error: null, errorInfo: null };
  mockChecklistState = { data: null, loading: false, error: null, errorInfo: null };

  mockUseGet.mockImplementation((url: string | null) => {
    if (url === '/vehicles/vehicle-12345678') return mockVehicleState;
    if (url === '/ai/lot-reviews/vehicle-12345678') return mockLotReviewState;
    if (url === '/ai/scrape-audits/vehicle-12345678') return mockScrapeAuditState;
    if (url === '/ai/pre-bid-checklists/vehicle-12345678') return mockChecklistState;
    return { data: null, loading: false, error: null, errorInfo: null };
  });

  // The gallery fallback effect only fires for Copart lots with a single stored
  // image; keep the promise pending by default so no test gets an act() warning.
  mockFetch.mockReturnValue(new Promise(() => {}));
  (global as { fetch?: unknown }).fetch = mockFetch;
});

afterAll(() => {
  delete (global as { fetch?: unknown }).fetch;
});

describe('VehicleDetailPage', () => {
  it('renders the inventory header and summary cards', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: '2020 Toyota Camry' })).toBeInTheDocument();
    expect(
      screen.getByText(/Purchased inventory record for lot #55443322 on COPART/),
    ).toBeInTheDocument();
    expect(screen.getByText('Inventory Status')).toBeInTheDocument();
    expect(screen.getByText('Purchased')).toBeInTheDocument();
    expect(screen.getByText('Est. Value')).toBeInTheDocument();
    expect(screen.getByText('$18,500.00')).toBeInTheDocument();
    expect(screen.getAllByText('Recorded').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Feb 15, 2026').length).toBeGreaterThan(0);
    expect(screen.getByTestId('landed-cost')).toHaveTextContent('bid:18500');
    expect(screen.queryByText('Pre-bid')).not.toBeInTheDocument();
  });

  it('renders the lot snapshot with source link and seller highlights', async () => {
    renderPage();

    expect(await screen.findByText('Lot Snapshot')).toBeInTheDocument();
    expect(screen.getByText('COPART · acct-1')).toBeInTheDocument();
    expect(screen.getByText('2020 TOYOTA CAMRY')).toBeInTheDocument();
    expect(screen.getByText('State Farm')).toBeInTheDocument();
    expect(screen.getByText('Feb 11, 2026')).toBeInTheDocument();
    expect(screen.getByText('Feb 12, 2026')).toBeInTheDocument();

    const sourceLink = screen.getByRole('link', { name: /Open Copart lot page/ });
    expect(sourceLink).toHaveAttribute('href', 'https://copart.example.com/55443322');

    expect(screen.getByText('Insurance seller')).toBeInTheDocument();
    expect(screen.getByText('Clean title')).toBeInTheDocument();
  });

  it('renders the vehicle profile fields and notes', async () => {
    renderPage();

    expect(await screen.findByText('Vehicle Profile')).toBeInTheDocument();
    expect(screen.getAllByText('55443322')).toHaveLength(2);
    expect(screen.getByText('1HGCM82633A004352')).toBeInTheDocument();
    expect(screen.getByText('Dallas, TX')).toBeInTheDocument();
    expect(screen.getByText('CLEAN')).toBeInTheDocument();
    expect(screen.getByText('58,000 mi')).toBeInTheDocument();
    expect(screen.getByText('Feb 10, 2026')).toBeInTheDocument();
    expect(screen.getByText('Front end')).toBeInTheDocument();
    expect(screen.getByText('Runs and drives.')).toBeInTheDocument();
  });

  it('renders the purchase ledger and billing snapshot', async () => {
    renderPage();

    expect(await screen.findByText('Purchase Ledger')).toBeInTheDocument();
    expect(screen.getByText('$12,000.00')).toBeInTheDocument();
    expect(screen.getByText('$800.00')).toBeInTheDocument();
    expect(screen.getAllByText('$12,800.00')).toHaveLength(2);

    expect(screen.getByText('Billing Snapshot')).toBeInTheDocument();
    expect(screen.getByText('partially paid')).toBeInTheDocument();
    expect(screen.getByText('$13,500.00')).toBeInTheDocument();
    expect(screen.getByText('$5,000.00')).toBeInTheDocument();
    expect(screen.getByText('$8,500.00')).toBeInTheDocument();
    expect(screen.getByText('INV-9001')).toBeInTheDocument();
    expect(screen.getByText('Mar 15, 2026')).toBeInTheDocument();
    expect(screen.getAllByText('2').length).toBeGreaterThan(0);
  });

  it('shows purchase and billing fallbacks when nothing is recorded', async () => {
    const vehicle = baseVehicle();
    mockVehicleState = {
      data: { ...vehicle, purchase: null },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderPage();

    expect(
      await screen.findByText(
        'Purchase pricing has not been recorded yet for this inventory record.',
      ),
    ).toBeInTheDocument();
  });

  it('shows the billing fallback when the invoice is missing', async () => {
    const vehicle = baseVehicle();
    mockVehicleState = {
      data: { ...vehicle, purchase: { ...vehicle.purchase, invoice: null } },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderPage();

    expect(
      await screen.findByText('Billing totals have not been attached to this purchase yet.'),
    ).toBeInTheDocument();
  });

  it('renders the inventory assignment and context cards', async () => {
    renderPage();

    expect(await screen.findByText('Inventory Assignment')).toBeInTheDocument();
    expect(screen.getByText('Acme Motors')).toBeInTheDocument();
    expect(screen.getByText('dealer-1')).toBeInTheDocument();
    expect(screen.getAllByText('Bob Broker')).toHaveLength(2);
    expect(screen.getByText('Code BR-1')).toBeInTheDocument();
    expect(screen.getByText('Cara Customer')).toBeInTheDocument();
    expect(screen.getByText('Code CU-1')).toBeInTheDocument();
    expect(screen.getByText('broker-1')).toBeInTheDocument();
    expect(screen.getByText('customer-1')).toBeInTheDocument();

    expect(screen.getByText('Inventory Context')).toBeInTheDocument();
    expect(screen.getByText('Purchased inventory view')).toBeInTheDocument();
    expect(screen.getByText('Current record status')).toBeInTheDocument();
  });

  it('renders auction activity rows', async () => {
    renderPage();

    expect(await screen.findByText('Auction Activity')).toBeInTheDocument();
    expect(screen.getByText('$11,500.00')).toBeInTheDocument();
    expect(screen.getByText('won')).toBeInTheDocument();
    expect(screen.getByText('outbid')).toBeInTheDocument();
    expect(screen.getByText('bid-1')).toBeInTheDocument();
    expect(screen.getByText('bid-2')).toBeInTheDocument();
    expect(screen.getByText('Feb 14, 2026')).toBeInTheDocument();
  });

  it('shows the auction activity empty state', async () => {
    const vehicle = baseVehicle();
    mockVehicleState = {
      data: { ...vehicle, bids: [] },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderPage();

    expect(
      await screen.findByText(
        'No auction activity is attached to this purchased inventory record.',
      ),
    ).toBeInTheDocument();
  });

  it('renders the AI lot review with narrative and signals', async () => {
    mockLotReviewState = { data: lotReview(), loading: false, error: null, errorInfo: null };

    renderPage();

    expect(await screen.findByText('AI Lot Review')).toBeInTheDocument();
    expect(screen.getByText('78% data confidence')).toBeInTheDocument();
    expect(screen.getByText('NVIDIA research added')).toBeInTheDocument();
    expect(screen.getByText('Advisory only, not an appraisal.')).toBeInTheDocument();
    expect(screen.getByText('$15,000.00')).toBeInTheDocument();
    expect(screen.getByText('$19,000.00')).toBeInTheDocument();
    expect(screen.getByText('$1,200.00')).toBeInTheDocument();
    expect(screen.getByText('Solid unit for the mileage.')).toBeInTheDocument();
    expect(screen.getByText('• Verify the title brand')).toBeInTheDocument();
    expect(screen.getByText('• Inspect the photo set')).toBeInTheDocument();
    expect(screen.getByText('Prior damage')).toBeInTheDocument();
    expect(screen.getByText('Front end damage reported.')).toBeInTheDocument();
    expect(screen.getByText('Based on: damage')).toBeInTheDocument();
  });

  it('renders AI lot review fallbacks when values and narrative are missing', async () => {
    mockLotReviewState = {
      data: {
        ...lotReview(),
        providerStatus: 'not-configured',
        suggestedBidCeiling: null,
        estimatedValue: null,
        acquisitionDelta: null,
        signals: [],
        narrative: null,
      },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderPage();

    expect(await screen.findByText('AI Lot Review')).toBeInTheDocument();
    expect(screen.getAllByText('Unavailable')).toHaveLength(3);
    expect(screen.queryByText('NVIDIA research added')).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'The stored lot data has no immediate risk flags. Confirm the auction source before acting.',
      ),
    ).toBeInTheDocument();
  });

  it('renders the AI scrape audit with issues', async () => {
    mockScrapeAuditState = { data: scrapeAudit(), loading: false, error: null, errorInfo: null };

    renderPage();

    expect(await screen.findByText('AI Scrape Audit')).toBeInTheDocument();
    expect(screen.getByText('needs review')).toBeInTheDocument();
    expect(screen.getByText('Audit disclaimer text.')).toBeInTheDocument();
    expect(screen.getByText('82/100')).toBeInTheDocument();
    expect(screen.getByText('verify fields')).toBeInTheDocument();
    expect(screen.getByText('missing vin')).toBeInTheDocument();
    expect(screen.getByText('VIN was not captured.')).toBeInTheDocument();
    expect(screen.getByText('Affected: vin')).toBeInTheDocument();
  });

  it('renders the AI scrape audit clean state', async () => {
    mockScrapeAuditState = {
      data: { ...scrapeAudit(), status: 'healthy', recommendedAction: 'none', issues: [] },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderPage();

    expect(await screen.findByText('AI Scrape Audit')).toBeInTheDocument();
    expect(screen.getByText('healthy')).toBeInTheDocument();
    expect(
      screen.getByText('The stored scrape is complete and internally consistent.'),
    ).toBeInTheDocument();
  });

  it('renders the AI pre-bid checklist', async () => {
    mockChecklistState = { data: checklist(), loading: false, error: null, errorInfo: null };

    renderPage();

    expect(await screen.findByText('AI Pre-Bid Readiness')).toBeInTheDocument();
    expect(screen.getByText('Two checks need review before bidding.')).toBeInTheDocument();
    expect(screen.getByText('review needed')).toBeInTheDocument();
    expect(screen.getByText('Broker assigned')).toBeInTheDocument();
    expect(screen.getByText('Confirm the broker can bid this lot.')).toBeInTheDocument();
    expect(screen.getByText('Verify: brokerId')).toBeInTheDocument();
    expect(screen.getByText('Checklist disclaimer text.')).toBeInTheDocument();
  });

  it('submits a pre-bid as a customer', async () => {
    const vehicle = baseVehicle();
    mockUser = { role: 'customer' };
    mockVehicleState = {
      data: { ...vehicle, status: 'watching' },
      loading: false,
      error: null,
      errorInfo: null,
    };
    mockPost.mockResolvedValue({ id: 'bid-9' });

    renderPage();

    fireEvent.change(await screen.findByPlaceholderText('Maximum amount'), {
      target: { value: '15,000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Request Pre-bid' }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/bids', {
        vehicleId: 'vehicle-12345678',
        brokerId: 'broker-1',
        customerId: 'customer-1',
        amount: 15000,
        source: 'desk',
      }),
    );
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Pre-bid request submitted',
      description: 'Your request for lot 55443322 is awaiting broker review.',
      variant: 'success',
    });
    expect(screen.getByPlaceholderText('Maximum amount')).toHaveValue('');
  });

  it('rejects a pre-bid without a positive amount', async () => {
    const vehicle = baseVehicle();
    mockVehicleState = {
      data: { ...vehicle, status: 'bidding' },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderPage();

    fireEvent.change(await screen.findByPlaceholderText('Maximum amount'), {
      target: { value: 'abc' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Pre-bid' }));

    expect(mockPost).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Enter a valid amount',
      description: 'Use a positive bid ceiling before submitting.',
      variant: 'error',
    });
  });

  it('reports a failed pre-bid', async () => {
    const vehicle = baseVehicle();
    mockVehicleState = {
      data: { ...vehicle, status: 'bidding' },
      loading: false,
      error: null,
      errorInfo: null,
    };
    mockPost.mockRejectedValue(new Error('Broker is offline'));

    renderPage();

    fireEvent.change(await screen.findByPlaceholderText('Maximum amount'), {
      target: { value: '9000' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Submit Pre-bid' }));
    });

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Pre-bid failed',
      description: 'Broker is offline',
      variant: 'error',
    });
  });

  it('renders the deduped gallery and the empty photo state', async () => {
    const { unmount } = renderPage();

    expect(await screen.findByTestId('gallery')).toHaveTextContent(
      'https://img.example/1.jpg|https://img.example/2.jpg',
    );

    unmount();

    const vehicle = baseVehicle();
    mockVehicleState = {
      data: { ...vehicle, imageUrl: null, imageUrls: [] },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderPage();

    expect(await screen.findByText('No lot photos saved yet')).toBeInTheDocument();
  });

  it('merges gallery images fetched from the fallback endpoint', async () => {
    const vehicle = baseVehicle();
    mockVehicleState = {
      data: { ...vehicle, imageUrls: [] },
      loading: false,
      error: null,
      errorInfo: null,
    };
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ images: ['https://img.example/f1.jpg'] }),
    });

    renderPage();

    await waitFor(() =>
      expect(screen.getByTestId('gallery')).toHaveTextContent(
        'https://img.example/1.jpg|https://img.example/f1.jpg',
      ),
    );
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/vehicles/vehicle-12345678/gallery',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('renders the loading skeleton', () => {
    mockVehicleState = { data: null, loading: true, error: null, errorInfo: null };

    renderPage();

    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
  });

  it('renders the API fallback and toast on error', () => {
    mockVehicleState = {
      data: null,
      loading: false,
      error: 'Service unavailable',
      errorInfo: { status: 500 },
    };

    renderPage();

    expect(screen.getByTestId('api-fallback')).toHaveTextContent(
      'Unable to load purchased inventory record: Service unavailable',
    );
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Unable to load purchased inventory record',
      description: 'Service unavailable',
      variant: 'error',
    });
  });

  it('notFound() when the vehicle is missing', () => {
    mockVehicleState = {
      data: null,
      loading: false,
      error: null,
      errorInfo: { status: 404 },
    };

    renderPage();

    expect(mockNotFound).toHaveBeenCalled();
  });
});
