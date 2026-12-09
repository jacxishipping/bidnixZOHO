import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import SavedSearchesPage from './page';

type QueryState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorInfo?: { status: number } | null;
};

type SavedSearch = {
  id: string;
  name: string;
  filters: Record<string, string | boolean | number | null>;
  updatedAt: string;
};

const mockUseGet = jest.fn();
const mockShowToast = jest.fn();
const mockDelete = jest.fn();
const mockPatch = jest.fn();
const mockPost = jest.fn();

let mockSavedSearchesState: QueryState<SavedSearch[]>;

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string, deps?: unknown[]) => mockUseGet(url, deps),
}));

jest.mock('@/lib/api', () => ({
  delete: (...args: unknown[]) => mockDelete(...args),
  patch: (...args: unknown[]) => mockPatch(...args),
  post: (...args: unknown[]) => mockPost(...args),
}));

const savedSearches: SavedSearch[] = [
  {
    id: 'search-1',
    name: 'Honda fronts',
    filters: { query: 'honda', make: 'Honda', model: null, minPrice: 1000, damage: 'front' },
    updatedAt: '2026-03-01T10:00:00.000Z',
  },
  {
    id: 'search-2',
    name: 'Everything',
    filters: {},
    updatedAt: '2026-03-02T10:00:00.000Z',
  },
];

const filtersTextarea = () => screen.getByLabelText('Search filters as JSON');

beforeEach(() => {
  mockUseGet.mockReset();
  mockShowToast.mockReset();
  mockDelete.mockReset();
  mockPatch.mockReset();
  mockPost.mockReset();

  mockSavedSearchesState = {
    data: savedSearches,
    loading: false,
    error: null,
    errorInfo: null,
  };
  mockUseGet.mockImplementation(() => mockSavedSearchesState);
});

describe('SavedSearchesPage', () => {
  it('renders saved searches with their filters', () => {
    render(<SavedSearchesPage />);

    expect(screen.getByRole('heading', { name: 'Saved Searches' })).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith('/broker-workspace/saved-searches', [0]);

    expect(screen.getByText('Honda fronts')).toBeInTheDocument();
    expect(
      screen.getByText(
        `Updated ${new Date(savedSearches[0].updatedAt).toLocaleDateString('en-US')}`,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/"query": "honda"/)).toBeInTheDocument();

    const links = screen.getAllByRole('link');
    // Only whitelisted filter keys are mapped, `query` becomes `search`, and nulls are dropped.
    expect(links[0]).toHaveAttribute(
      'href',
      '/vehicle-search?search=honda&make=Honda&damage=front',
    );
    expect(links[1]).toHaveAttribute('href', '/vehicle-search');
  });

  it('shows the loading, error and empty states', () => {
    mockSavedSearchesState = { data: null, loading: true, error: null, errorInfo: null };
    const { rerender } = render(<SavedSearchesPage />);

    expect(screen.getByText('Loading saved searches...')).toBeInTheDocument();

    mockSavedSearchesState = {
      data: null,
      loading: false,
      error: 'Server error',
      errorInfo: { status: 500 },
    };
    rerender(<SavedSearchesPage />);

    expect(screen.getByText('Unable to load saved searches')).toBeInTheDocument();
    expect(screen.getByText('Server error')).toBeInTheDocument();

    mockSavedSearchesState = { data: [], loading: false, error: null, errorInfo: null };
    rerender(<SavedSearchesPage />);

    expect(screen.getByText('No saved searches yet.')).toBeInTheDocument();
  });

  it('requires a name before saving', () => {
    render(<SavedSearchesPage />);

    fireEvent.click(screen.getByRole('button', { name: /Save search/ }));

    expect(mockPost).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Name required',
      description: 'Enter a name for this search.',
      variant: 'error',
    });
  });

  it('rejects filters that are not a JSON object', () => {
    render(<SavedSearchesPage />);

    fireEvent.change(screen.getByPlaceholderText('Search name'), {
      target: { value: 'Broken' },
    });
    fireEvent.change(filtersTextarea(), { target: { value: '[1, 2]' } });
    fireEvent.click(screen.getByRole('button', { name: /Save search/ }));

    expect(mockPost).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Invalid filters',
      description: 'Filters must be a JSON object.',
      variant: 'error',
    });

    fireEvent.change(filtersTextarea(), { target: { value: '{not json' } });
    fireEvent.click(screen.getByRole('button', { name: /Save search/ }));

    expect(mockPost).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Invalid filters' }),
    );
  });

  it('creates a saved search and reloads the list', async () => {
    mockPost.mockResolvedValue({ id: 'search-3' });
    render(<SavedSearchesPage />);

    fireEvent.change(screen.getByPlaceholderText('Search name'), {
      target: { value: '  Cheap trucks ' },
    });
    fireEvent.change(filtersTextarea(), { target: { value: '{"make":"Ford"}' } });
    fireEvent.click(screen.getByRole('button', { name: /Save search/ }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/broker-workspace/saved-searches', {
        name: 'Cheap trucks',
        filters: { make: 'Ford' },
      }),
    );
    expect(mockShowToast).toHaveBeenCalledWith({ title: 'Search saved', variant: 'success' });
    expect(mockUseGet).toHaveBeenLastCalledWith('/broker-workspace/saved-searches', [1]);
  });

  it('edits an existing saved search', async () => {
    mockPatch.mockResolvedValue({});
    render(<SavedSearchesPage />);

    fireEvent.click(screen.getAllByRole('button', { name: /Edit/ })[0]);

    expect(screen.getByRole('heading', { name: 'Edit saved search' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Search name')).toHaveValue('Honda fronts');
    expect(filtersTextarea()).toHaveValue(JSON.stringify(savedSearches[0].filters, null, 2));

    fireEvent.change(screen.getByPlaceholderText('Search name'), {
      target: { value: 'Honda only' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Update search/ }));

    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith('/broker-workspace/saved-searches/search-1', {
        name: 'Honda only',
        filters: savedSearches[0].filters,
      }),
    );
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Saved search updated',
      variant: 'success',
    });
  });

  it('cancels editing', () => {
    render(<SavedSearchesPage />);

    fireEvent.click(screen.getAllByRole('button', { name: /Edit/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: /Cancel/ }));

    expect(screen.getByRole('heading', { name: 'New saved search' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Search name')).toHaveValue('');
    expect(filtersTextarea()).toHaveValue('{}');
  });

  it('reports save failures', async () => {
    mockPost.mockRejectedValue(new Error('Forbidden'));
    render(<SavedSearchesPage />);

    fireEvent.change(screen.getByPlaceholderText('Search name'), {
      target: { value: 'Broken' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save search/ }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Unable to save search',
        description: 'Forbidden',
        variant: 'error',
      }),
    );
  });

  it('removes a saved search', async () => {
    mockDelete.mockResolvedValue(undefined);
    render(<SavedSearchesPage />);

    fireEvent.click(screen.getAllByRole('button', { name: /Remove/ })[0]);

    await waitFor(() =>
      expect(mockDelete).toHaveBeenCalledWith('/broker-workspace/saved-searches/search-1'),
    );
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Saved search removed',
      variant: 'success',
    });
    expect(mockUseGet).toHaveBeenLastCalledWith('/broker-workspace/saved-searches', [1]);
  });

  it('reports removal failures', async () => {
    mockDelete.mockRejectedValue(new Error('Not found'));
    render(<SavedSearchesPage />);

    fireEvent.click(screen.getAllByRole('button', { name: /Remove/ })[0]);

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Unable to remove search',
        description: 'Not found',
        variant: 'error',
      }),
    );
  });
});
