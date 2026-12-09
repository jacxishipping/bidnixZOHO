import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import VehiclesPage from './page';
import type { PaginatedResponse, Vehicle } from '@/shared/types';

type QueryState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorInfo?: { status: number } | null;
};

const mockUseGet = jest.fn();
const mockUsePost = jest.fn();
const mockExecute = jest.fn();
const mockPush = jest.fn();
const mockShowToast = jest.fn();
const mockExportToCsv = jest.fn();

let mockSearchParams: URLSearchParams;
let mockVehiclesState: QueryState<PaginatedResponse<Vehicle>>;
let mockImportState: { execute: jest.Mock; loading: boolean };

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => mockSearchParams,
}));

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string) => mockUseGet(url),
  usePost: (url: string) => {
    mockUsePost(url);
    return mockImportState;
  },
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

jest.mock('@/hooks/useDebounce', () => ({
  useDebounce: (value: unknown) => value,
}));

jest.mock('@/lib/export-csv', () => ({
  exportToCsv: (...args: unknown[]) => mockExportToCsv(...args),
}));

const vehicles: Vehicle[] = [
  {
    id: 'veh-1',
    lotNumber: '74029845',
    year: 2021,
    make: 'Toyota',
    model: 'Camry',
    platform: 'copart',
    status: 'won',
    location: 'CA - Los Angeles',
    estimatedValue: 1000,
    dealerId: 'dealer-1',
    brokerId: 'broker-1',
    customerId: 'customer-1',
    createdAt: '2026-03-01T10:00:00.000Z',
  },
  {
    id: 'veh-2',
    lotNumber: '74029846',
    year: 2019,
    make: 'Honda',
    model: 'Civic',
    platform: 'iaai',
    status: 'bidding',
    location: null,
    estimatedValue: 2500,
    dealerId: 'dealer-1',
    brokerId: 'broker-1',
    customerId: 'customer-1',
    createdAt: '2026-03-01T10:00:00.000Z',
  },
];

const lastVehiclesUrl = (): string | undefined => {
  const calls = mockUseGet.mock.calls;
  return calls[calls.length - 1]?.[0] as string | undefined;
};

const paginationButton = (container: HTMLElement, icon: 'left' | 'right') => {
  const button = container.querySelector(`.lucide-chevron-${icon}`)?.closest('button');
  if (!button) throw new Error(`Missing chevron-${icon} button`);
  return button;
};

beforeEach(() => {
  mockUseGet.mockReset();
  mockUsePost.mockReset();
  mockExecute.mockReset();
  mockPush.mockReset();
  mockShowToast.mockReset();
  mockExportToCsv.mockReset();

  mockSearchParams = new URLSearchParams();
  mockVehiclesState = {
    data: { data: vehicles, total: 25, limit: 10, offset: 0 },
    loading: false,
    error: null,
    errorInfo: null,
  };
  mockImportState = { execute: mockExecute, loading: false };

  mockUseGet.mockImplementation(() => mockVehiclesState);
});

describe('VehiclesPage', () => {
  it('renders purchased vehicles with summary metrics', () => {
    render(<VehiclesPage />);

    expect(screen.getByRole('heading', { name: 'Purchased Inventory' })).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith('/vehicles?limit=10&offset=0');
    expect(mockUsePost).toHaveBeenCalledWith('/vehicles/import/copart-lot');

    expect(screen.getByText('25')).toBeInTheDocument();
    expect(screen.getByText('$3,500')).toBeInTheDocument();
    expect(screen.getByText('COPART 1 · IAAI 1')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: '74029845' })).toHaveAttribute(
      'href',
      '/vehicles/veh-1',
    );
    expect(screen.getByText('2021 Toyota Camry')).toBeInTheDocument();

    const table = screen.getByRole('table');
    expect(within(table).getByText('COPART')).toBeInTheDocument();
    expect(within(table).getByText('IAAI')).toBeInTheDocument();
    expect(within(table).getByText('purchased')).toBeInTheDocument();
    expect(within(table).getByText('bidding')).toBeInTheDocument();
    expect(within(table).getByText('CA - Los Angeles')).toBeInTheDocument();
    expect(within(table).getByText('$1,000')).toBeInTheDocument();
    expect(within(table).getByText('$2,500')).toBeInTheDocument();
    expect(within(table).getByLabelText('View lot 74029846')).toBeInTheDocument();
    expect(screen.getByText('Showing 1-2 of 25')).toBeInTheDocument();
  });

  it('filters by platform', () => {
    render(<VehiclesPage />);

    fireEvent.change(screen.getByLabelText('Filter by platform'), {
      target: { value: 'copart' },
    });

    expect(lastVehiclesUrl()).toBe('/vehicles?limit=10&offset=0&platform=copart');
  });

  it('searches vehicles and resets to the first page', () => {
    const { container } = render(<VehiclesPage />);

    fireEvent.click(paginationButton(container, 'right'));
    expect(lastVehiclesUrl()).toBe('/vehicles?limit=10&offset=10');

    fireEvent.change(screen.getByPlaceholderText(/Search purchased lots, VINs, makes, models/), {
      target: { value: 'camry' },
    });

    expect(lastVehiclesUrl()).toBe('/vehicles?limit=10&offset=0&search=camry');
  });

  it('seeds the search box from the global search query', () => {
    mockSearchParams = new URLSearchParams('search=lot-123');
    render(<VehiclesPage />);

    expect(screen.getByPlaceholderText(/Search purchased lots, VINs, makes, models/)).toHaveValue(
      'lot-123',
    );
    expect(lastVehiclesUrl()).toBe('/vehicles?limit=10&offset=0&search=lot-123');
  });

  it('paginates and changes the page size', () => {
    const { container } = render(<VehiclesPage />);

    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    expect(paginationButton(container, 'left')).toBeDisabled();
    expect(paginationButton(container, 'right')).toBeEnabled();

    fireEvent.click(paginationButton(container, 'right'));
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
    expect(lastVehiclesUrl()).toBe('/vehicles?limit=10&offset=10');

    fireEvent.click(paginationButton(container, 'left'));
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '5' } });
    expect(screen.getByText('Page 1 of 5')).toBeInTheDocument();
    expect(lastVehiclesUrl()).toBe('/vehicles?limit=5&offset=0');
  });

  it('exports the visible vehicles', () => {
    render(<VehiclesPage />);

    fireEvent.click(screen.getByRole('button', { name: /Export Visible/ }));

    expect(mockExportToCsv).toHaveBeenCalledWith(
      'purchased-inventory',
      vehicles,
      expect.arrayContaining([
        { key: 'lotNumber', label: 'Lot #' },
        { key: 'vin', label: 'VIN' },
        { key: 'customerId', label: 'Customer ID' },
      ]),
    );
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Export complete',
      description: '2 purchased vehicle(s) exported.',
      variant: 'success',
    });
  });

  it('disables the export when no vehicles are visible', () => {
    mockVehiclesState = {
      data: { data: [], total: 0, limit: 10, offset: 0 },
      loading: false,
      error: null,
      errorInfo: null,
    };
    render(<VehiclesPage />);

    expect(screen.getByRole('button', { name: /Export Visible/ })).toBeDisabled();
    expect(
      screen.getByText('No purchased vehicles match your current filters.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Showing 0-0 of 0')).toBeInTheDocument();
  });

  it('requires a lot before importing', () => {
    render(<VehiclesPage />);

    fireEvent.click(screen.getByRole('button', { name: /Open Lot/ }));

    expect(mockExecute).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Enter a Copart lot',
      description: 'Paste a Copart lot URL or type the lot number.',
      variant: 'error',
    });
  });

  it('imports a Copart lot and opens it', async () => {
    mockExecute.mockResolvedValue({ vehicleId: 'veh-9', created: true, lotNumber: '74029845' });
    render(<VehiclesPage />);

    fireEvent.change(screen.getByPlaceholderText(/copart\.com\/lot/), {
      target: { value: ' 74029845 ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Open Lot/ }));

    expect(mockExecute).toHaveBeenCalledWith({ lotInput: '74029845' });
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Copart lot imported',
        description: 'Lot 74029845 is ready to view.',
        variant: 'success',
      }),
    );
    expect(mockPush).toHaveBeenCalledWith('/vehicles/veh-9');
    expect(screen.getByPlaceholderText(/copart\.com\/lot/)).toHaveValue('');
  });

  it('reports an import failure', async () => {
    mockExecute.mockRejectedValue(new Error('Lot not found'));
    render(<VehiclesPage />);

    fireEvent.change(screen.getByPlaceholderText(/copart\.com\/lot/), {
      target: { value: '74029845' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Open Lot/ }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Unable to import Copart lot',
        description: 'Lot not found',
        variant: 'error',
      }),
    );
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('shows the skeleton while loading', () => {
    mockVehiclesState = { data: null, loading: true, error: null, errorInfo: null };
    const { container } = render(<VehiclesPage />);

    expect(container.querySelector('.animate-pulse')).not.toBeNull();
  });

  it('shows the error fallback and a toast', () => {
    mockVehiclesState = {
      data: null,
      loading: false,
      error: 'Server error',
      errorInfo: { status: 500 },
    };
    render(<VehiclesPage />);

    expect(screen.getByText('Unable to load purchased inventory')).toBeInTheDocument();
    expect(screen.getByText('Server error')).toBeInTheDocument();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Unable to fetch vehicles',
      description: 'Server error',
      variant: 'error',
    });
  });
});
