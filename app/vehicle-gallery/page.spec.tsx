import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import VehicleGalleryPage from './page';
import type { PaginatedResponse, Vehicle } from '@/shared/types';

const mockUseGet = jest.fn();

jest.mock('@/hooks/useApi', () => ({
  useGet: (...args: unknown[]) => mockUseGet(...args),
}));

jest.mock('@/components/layout/app-shell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/components/shared/fullscreen-image-gallery', () => ({
  FullscreenImageGallery: ({
    images,
    title,
    variant,
  }: {
    images: string[];
    title: string;
    variant?: string;
  }) => (
    <div data-testid="gallery" data-variant={variant}>
      <span>{title}</span>
      <span>{`${images.length} images`}</span>
    </div>
  ),
}));

function makeVehicle(overrides: Partial<Vehicle> = {}): Vehicle {
  return {
    id: 'veh-1',
    lotNumber: '12345678',
    vin: '1HGCM82633A004352',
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
  return { data, total, limit: 12, offset: 0 };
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

describe('VehicleGalleryPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('requests the first page of won vehicles by default', () => {
    mockResult({ data: makeResponse([]) });

    render(<VehicleGalleryPage />);

    expect(mockUseGet).toHaveBeenCalledWith('/vehicles?limit=12&offset=0&status=won');
  });

  it('renders a card for every vehicle', () => {
    mockResult({
      data: makeResponse([
        makeVehicle({ id: 'a', year: 2019, make: 'Honda', model: 'Accord' }),
        makeVehicle({ id: 'b', year: 2021, make: 'Toyota', model: 'Camry' }),
      ]),
    });

    render(<VehicleGalleryPage />);

    expect(screen.getByText('2019 Honda Accord')).toBeInTheDocument();
    expect(screen.getByText('2021 Toyota Camry')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /open vehicle/i })).toHaveLength(2);
  });

  it('falls back to the lot number when year, make and model are missing', () => {
    mockResult({
      data: makeResponse([makeVehicle({ year: undefined, make: undefined, model: undefined })]),
    });

    render(<VehicleGalleryPage />);

    expect(screen.getByRole('link', { name: 'Lot 12345678' })).toBeInTheDocument();
  });

  it('shows estimated value, damage and status badge', () => {
    mockResult({
      data: makeResponse([
        makeVehicle({ estimatedValue: 12500, damage: 'Front end', status: 'bidding' }),
      ]),
    });

    render(<VehicleGalleryPage />);

    expect(screen.getByText('Est. $12,500')).toBeInTheDocument();
    expect(screen.getByText('Front end')).toBeInTheDocument();
    expect(screen.getByText('bidding')).toBeInTheDocument();
  });

  it('deduplicates gallery images and renders a placeholder without photos', () => {
    mockResult({
      data: makeResponse([
        makeVehicle({
          id: 'with-images',
          imageUrl: 'https://cdn.example.com/1.jpg',
          imageUrls: ['https://cdn.example.com/1.jpg', 'https://cdn.example.com/2.jpg'],
        }),
        makeVehicle({ id: 'no-images', year: 2020, make: 'Ford', model: 'F-150' }),
      ]),
    });

    const { container } = render(<VehicleGalleryPage />);

    expect(screen.getByText('2 images')).toBeInTheDocument();
    expect(screen.getByTestId('gallery')).toHaveAttribute('data-variant', 'card');
    expect(container.querySelectorAll('.lucide-image')).toHaveLength(1);
  });

  it('links each card to its vehicle detail page', () => {
    mockResult({ data: makeResponse([makeVehicle({ id: 'veh-42' })]) });

    render(<VehicleGalleryPage />);

    expect(screen.getByRole('link', { name: '2019 Honda Accord' })).toHaveAttribute(
      'href',
      '/vehicles/veh-42',
    );
    expect(screen.getByRole('link', { name: /open vehicle/i })).toHaveAttribute(
      'href',
      '/vehicles/veh-42',
    );
  });

  it('changing the status filter resets pagination and refetches', async () => {
    const user = userEvent.setup();
    mockResult({ data: makeResponse([makeVehicle()], 24) });

    render(<VehicleGalleryPage />);

    await user.click(screen.getByRole('button', { name: /next/i }));
    expect(mockUseGet).toHaveBeenLastCalledWith('/vehicles?limit=12&offset=12&status=won');

    await user.selectOptions(screen.getByLabelText('Status'), 'lost');

    expect(mockUseGet).toHaveBeenLastCalledWith('/vehicles?limit=12&offset=0&status=lost');
  });

  it('omits the status query parameter when filtering by all statuses', async () => {
    const user = userEvent.setup();
    mockResult({ data: makeResponse([makeVehicle()]) });

    render(<VehicleGalleryPage />);

    await user.selectOptions(screen.getByLabelText('Status'), 'all');

    expect(mockUseGet).toHaveBeenLastCalledWith('/vehicles?limit=12&offset=0');
  });

  it('paginates forwards and backwards within the total page count', async () => {
    const user = userEvent.setup();
    mockResult({ data: makeResponse([makeVehicle()], 30) });

    render(<VehicleGalleryPage />);

    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /previous/i }));
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
  });

  it('hides pagination when everything fits on one page', () => {
    mockResult({ data: makeResponse([makeVehicle()], 5) });

    render(<VehicleGalleryPage />);

    expect(screen.queryByText(/page 1 of/i)).not.toBeInTheDocument();
  });

  it('shows the empty state when no vehicles match', () => {
    mockResult({ data: makeResponse([]) });

    render(<VehicleGalleryPage />);

    expect(screen.getByText('No vehicles match the current filter.')).toBeInTheDocument();
  });

  it('shows a skeleton while loading', () => {
    mockResult({ loading: true });

    render(<VehicleGalleryPage />);

    expect(screen.queryByText('No vehicles match the current filter.')).not.toBeInTheDocument();
  });

  it('shows the API fallback on error instead of the grid', () => {
    mockResult({ error: 'Boom' });

    render(<VehicleGalleryPage />);

    expect(screen.getByText('Unable to load vehicles')).toBeInTheDocument();
    expect(screen.getByText('Boom')).toBeInTheDocument();
    expect(screen.queryByText('No vehicles match the current filter.')).not.toBeInTheDocument();
  });

  it('keeps the skeleton visible while a retry is loading even if an old error remains', () => {
    mockResult({ loading: true, error: 'Boom' });

    render(<VehicleGalleryPage />);

    expect(screen.queryByText('Unable to load vehicles')).not.toBeInTheDocument();
  });

  it('renders nothing but the header when data is still null and not loading', () => {
    mockResult({ data: null });

    render(<VehicleGalleryPage />);

    expect(screen.getByRole('heading', { name: 'Vehicle Gallery' })).toBeInTheDocument();
    expect(screen.getByText('No vehicles match the current filter.')).toBeInTheDocument();
  });

  it('waits for the filter change to propagate to the query', async () => {
    const user = userEvent.setup();
    mockResult({ data: makeResponse([makeVehicle()]) });

    render(<VehicleGalleryPage />);

    await user.selectOptions(screen.getByLabelText('Status'), 'watching');

    await waitFor(() =>
      expect(mockUseGet).toHaveBeenLastCalledWith('/vehicles?limit=12&offset=0&status=watching'),
    );
  });
});
