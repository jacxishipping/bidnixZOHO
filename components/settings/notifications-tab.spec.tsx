import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { NotificationsTab } from './notifications-tab';

const mockShowToast = jest.fn();
const mockPatch = jest.fn();
const mockUseGet = jest.fn();

jest.mock('@/hooks/useApi', () => ({
  useGet: (...args: unknown[]) => mockUseGet(...args),
}));

jest.mock('@/lib/api', () => ({
  patch: (...args: unknown[]) => mockPatch(...args),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const allEnabled = {
  bidEvents: true,
  saleChanges: true,
  approvalRequests: true,
  paymentDue: true,
  syncFailures: true,
};

function renderTab() {
  return render(<NotificationsTab />);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockUseGet.mockReturnValue({ data: allEnabled, error: undefined });
  mockPatch.mockResolvedValue({});
});

describe('NotificationsTab', () => {
  it('loads the notification preferences', () => {
    renderTab();

    expect(mockUseGet).toHaveBeenCalledWith('/notifications/preferences');
    expect(screen.getByText('Notification Preferences')).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(5);
  });

  it('renders each preference checked until the server says otherwise', () => {
    mockUseGet.mockReturnValue({ data: undefined, error: undefined });

    renderTab();

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(5);
    for (const checkbox of checkboxes) {
      expect(checkbox).toBeChecked();
      expect(checkbox).toBeDisabled();
    }
  });

  it('reflects the loaded preference values', () => {
    mockUseGet.mockReturnValue({
      data: { ...allEnabled, bidEvents: false, paymentDue: false },
      error: undefined,
    });

    renderTab();

    expect(screen.getByRole('checkbox', { name: /Bid activity/ })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Sale changes/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Payment due/ })).not.toBeChecked();
  });

  it('patches the inverted preference on success', async () => {
    mockUseGet.mockReturnValue({
      data: { ...allEnabled, bidEvents: false },
      error: undefined,
    });
    // jsdom cannot navigate, so the reload that follows a successful save
    // reports a not-implemented error; silence it without hiding the error.
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

    renderTab();
    fireEvent.click(screen.getByRole('checkbox', { name: /Bid activity/ }));

    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith('/notifications/preferences', { bidEvents: true }),
    );
    await act(async () => {});
    consoleError.mockRestore();
  });

  it('shows an error toast when the update fails', async () => {
    mockPatch.mockRejectedValue(new Error('Forbidden'));
    renderTab();

    fireEvent.click(screen.getByRole('checkbox', { name: /Sale changes/ }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Preference update failed',
        description: 'Forbidden',
        variant: 'error',
      }),
    );
  });

  it('renders the API fallback when preferences cannot be loaded', () => {
    mockUseGet.mockReturnValue({ data: undefined, error: 'Service unavailable' });

    renderTab();

    expect(screen.getByText('Unable to load notification preferences')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
