import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MyVehiclesPage from './page';
import type { PaginatedResponse, Vehicle } from '@/shared/types';

const mockUseGet = jest.fn();

jest.mock('@/hooks/useApi', () => ({
  useGet: (...args: unknown[]) => mockUseGet(...args),
}));

jest.mock('@/components/layout/app-shell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

function makeVehicle(overrides: Partial<Vehicle> = {}): Vehicle {
  return {
    id: 'veh-1',
    lotNumber: '12345678',
    make: 'Honda',
    model: 'Accord',
    year: 2019,
    platform: 'copart',
    status: 'won',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as Vehicle;
}

function makeResponse(data: Vehicle[], total = data.length): PaginatedResponse<Vehicle> {
  return { data, total, limit: 10, offset: 0 };
}

function mockResult(result: {
  data?: PaginatedResponse<Vehicle> | null;
  loading?: boolean;
  error?: string | null;
}) {
  mockUseGet.mockReturnValue({
    data: result.data ?? null,
    loading: result.loading ?? false,
    error: result.error ?? null,
  });
}

describe('MyVehiclesPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('requests the first page of the user vehicles', () => {
    mockResult({ data: makeResponse([]) });

    render(<MyVehiclesPage />);

    expect(mockUseGet).toHaveBeenCalledWith('/vehicles/my?limit=10&offset=0');
  });

  it('renders the table headers', () => {
    mockResult({ data: makeResponse([]) });

    render(<MyVehiclesPage />);

    for (const header of ['Lot #', 'Year', 'Make', 'Model', 'Status']) {
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
  });

  it('renders a row per vehicle', () => {
    mockResult({
      data: makeResponse([
        makeVehicle({ id: 'a', lotNumber: 'LOT-A', year: 2019, make: 'Honda', model: 'Accord' }),
        makeVehicle({ id: 'b', lotNumber: 'LOT-B', year: 2021, make: 'Toyota', model: 'Camry' }),
      ]),
    });

    render(<MyVehiclesPage />);

    expect(screen.getByText('LOT-A')).toBeInTheDocument();
    expect(screen.getByText('Accord')).toBeInTheDocument();
    expect(screen.getByText('LOT-B')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });

  it('uses an em dash for missing year, make and model', () => {
    mockResult({
      data: makeResponse([makeVehicle({ year: undefined, make: undefined, model: undefined })]),
    });

    render(<MyVehiclesPage />);

    expect(screen.getAllByText('—')).toHaveLength(3);
  });

  it('shows the status of each vehicle', () => {
    mockResult({
      data: makeResponse([
        makeVehicle({ id: 'a', status: 'won' }),
        makeVehicle({ id: 'b', status: 'bidding' }),
      ]),
    });

    render(<MyVehiclesPage />);

    expect(screen.getByText('won')).toBeInTheDocument();
    expect(screen.getByText('bidding')).toBeInTheDocument();
  });

  it('shows the empty message when there are no vehicles', () => {
    mockResult({ data: makeResponse([]) });

    render(<MyVehiclesPage />);

    expect(screen.getByText('No vehicles yet.')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });

  it('paginates forward and backward', async () => {
    const user = userEvent.setup();
    mockResult({ data: makeResponse([makeVehicle()], 25) });

    const { container } = render(<MyVehiclesPage />);

    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    const previous = container.querySelector('.lucide-chevron-left')?.closest('button');
    expect(previous).toBeDisabled();

    await user.click(
      container.querySelector('.lucide-chevron-right')?.closest('button') as HTMLElement,
    );
    expect(mockUseGet).toHaveBeenLastCalledWith('/vehicles/my?limit=10&offset=10');
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();

    await user.click(previous as HTMLElement);
    expect(mockUseGet).toHaveBeenLastCalledWith('/vehicles/my?limit=10&offset=0');
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
  });

  it('disables next on the last page', async () => {
    const user = userEvent.setup();
    mockResult({ data: makeResponse([makeVehicle()], 11) });

    const { container } = render(<MyVehiclesPage />);

    await user.click(
      container.querySelector('.lucide-chevron-right')?.closest('button') as HTMLElement,
    );

    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(container.querySelector('.lucide-chevron-right')?.closest('button')).toBeDisabled();
  });

  it('shows a skeleton while loading', () => {
    mockResult({ loading: true });

    render(<MyVehiclesPage />);

    expect(screen.queryByText('No vehicles yet.')).not.toBeInTheDocument();
  });

  it('shows the API fallback on error', () => {
    mockResult({ error: 'Server exploded' });

    render(<MyVehiclesPage />);

    expect(screen.getByText('Unable to load your vehicles')).toBeInTheDocument();
    expect(screen.getByText('Server exploded')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('hides the error while a retry is loading', () => {
    mockResult({ loading: true, error: 'Server exploded' });

    render(<MyVehiclesPage />);

    expect(screen.queryByText('Unable to load your vehicles')).not.toBeInTheDocument();
  });

  it('treats null data as an empty table', () => {
    mockResult({ data: null });

    render(<MyVehiclesPage />);

    expect(screen.getByText('No vehicles yet.')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });
});
