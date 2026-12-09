import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import AddAuctionAccountPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };
type Dealer = { id: string; name: string };

const mockPush = jest.fn();
const mockUseGet = jest.fn();
const mockGet = jest.fn();
const mockExecute = jest.fn();

let mockDealersState: QueryState<{ data: Dealer[] }>;
let mockPostState: { execute: jest.Mock; loading: boolean; error: string | null };

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string) => mockUseGet(url),
  usePost: () => mockPostState,
}));

jest.mock('@/lib/api', () => ({
  get: (...args: unknown[]) => mockGet(...args),
}));

const dealers: Dealer[] = [
  { id: 'd1', name: 'Dealer One' },
  { id: 'd2', name: 'Dealer Two' },
];

const fillStepOne = (platform?: 'Copart' | 'IAAI') => {
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'd1' } });
  if (platform) {
    fireEvent.click(screen.getByRole('button', { name: platform }));
  }
  fireEvent.click(screen.getByRole('button', { name: 'Next Step' }));
};

const fillCredentials = (email = 'buyer@example.com', password = 'secret') => {
  fireEvent.change(screen.getByPlaceholderText('buyer@example.com'), {
    target: { value: email },
  });
  fireEvent.change(screen.getByPlaceholderText('••••••••'), {
    target: { value: password },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Next Step' }));
};

const goToReview = (platform?: 'Copart' | 'IAAI') => {
  fillStepOne(platform);
  fillCredentials();
};

beforeEach(() => {
  mockPush.mockReset();
  mockUseGet.mockReset();
  mockGet.mockReset();
  mockExecute.mockReset();

  mockDealersState = { data: { data: dealers }, loading: false, error: null };
  mockPostState = { execute: mockExecute, loading: false, error: null };
  mockUseGet.mockImplementation(() => mockDealersState);
});

describe('AddAuctionAccountPage', () => {
  it('renders the first wizard step with dealership options', () => {
    render(<AddAuctionAccountPage />);

    expect(screen.getByRole('heading', { name: 'Add Auction Account' })).toBeInTheDocument();
    expect(screen.getByText('Step 1')).toBeInTheDocument();
    expect(screen.getByText('Account Details')).toBeInTheDocument();
    expect(screen.getByText('Credentials')).toBeInTheDocument();
    expect(screen.getByText('Review & Link')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Dealer One' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Dealer Two' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
    expect(mockUseGet).toHaveBeenCalledWith('/dealers?limit=100');

    fireEvent.click(screen.getAllByRole('button', { name: 'Back To Accounts' })[0]);
    expect(mockPush).toHaveBeenCalledWith('/auction-accounts');
  });

  it('auto-selects the only dealership', () => {
    mockDealersState = { data: { data: [dealers[0]] }, loading: false, error: null };
    render(<AddAuctionAccountPage />);

    expect(screen.getByRole('combobox')).toHaveValue('d1');
  });

  it('validates each step before advancing', () => {
    render(<AddAuctionAccountPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Next Step' }));
    expect(
      screen.getByText('Select an owner dealership before moving to the next step.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toBeInTheDocument();

    fillStepOne();
    expect(screen.getByPlaceholderText('buyer@example.com')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next Step' }));
    expect(screen.getByText('Enter the auction login email to continue.')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('buyer@example.com'), {
      target: { value: 'buyer@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Next Step' }));
    expect(screen.getByText('Enter the auction login password to continue.')).toBeInTheDocument();
  });

  it('reviews the account details before linking', () => {
    render(<AddAuctionAccountPage />);

    fillStepOne('IAAI');
    fillCredentials(' Buyer@Example.com ', 'secret');

    expect(screen.getByText('Review Account Setup')).toBeInTheDocument();
    expect(screen.getByText('Dealer One')).toBeInTheDocument();
    expect(screen.getByText('IAAI')).toBeInTheDocument();
    expect(screen.getByText('Buyer@Example.com')).toBeInTheDocument();
    expect(screen.getByText('••••••••')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByPlaceholderText('buyer@example.com')).toHaveValue('Buyer@Example.com');
  });

  it('links an IAAI account and can start another', async () => {
    mockExecute.mockResolvedValue({ id: 'acct-1', platform: 'iaai' });
    render(<AddAuctionAccountPage />);

    goToReview('IAAI');
    fireEvent.click(screen.getByRole('button', { name: 'Link Account' }));

    await waitFor(() =>
      expect(mockExecute).toHaveBeenCalledWith({
        dealerId: 'd1',
        platform: 'iaai',
        email: 'buyer@example.com',
        password: 'secret',
        status: 'active',
      }),
    );
    expect(mockGet).not.toHaveBeenCalled();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(
      screen.getByText('Account saved. It is ready to manage from the stored account list.'),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Back To Accounts' })).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Add Another Account' }));
    expect(screen.getByText('Step 1')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveValue('');
  });

  it('waits for Copart verification before marking the account saved', async () => {
    mockExecute.mockResolvedValue({ id: 'acct-c', platform: 'copart' });
    mockGet.mockResolvedValue({ setupStatus: 'succeeded', setupLastError: null });
    render(<AddAuctionAccountPage />);

    goToReview();
    fireEvent.click(screen.getByRole('button', { name: 'Link Account' }));

    await waitFor(() =>
      expect(mockGet).toHaveBeenCalledWith('/auction-accounts/acct-c/setup-status'),
    );
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '85');
    expect(
      await screen.findByText(
        'Copart verification completed. Session token/cookies and account health are now stored.',
      ),
    ).toBeInTheDocument();
  });

  it('surfaces a failed Copart verification and lets the user retry', async () => {
    mockExecute.mockResolvedValue({ id: 'acct-c', platform: 'copart' });
    mockGet.mockResolvedValue({
      setupStatus: 'failed',
      setupLastError: 'Copart rejected the login',
    });
    render(<AddAuctionAccountPage />);

    goToReview();
    fireEvent.click(screen.getByRole('button', { name: 'Link Account' }));

    expect(await screen.findByText('Copart rejected the login')).toBeInTheDocument();
    expect(screen.getByText('Account setup stopped')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Link Account' })).toBeEnabled();
  });

  it('falls back to a generic Copart failure message', async () => {
    mockExecute.mockResolvedValue({ id: 'acct-c', platform: 'copart' });
    mockGet.mockResolvedValue({ setupStatus: 'failed', setupLastError: null });
    render(<AddAuctionAccountPage />);

    goToReview();
    fireEvent.click(screen.getByRole('button', { name: 'Link Account' }));

    expect(
      await screen.findByText(
        'Copart verification failed. Confirm the account credentials and complete any Copart verification requirements before retrying.',
      ),
    ).toBeInTheDocument();
  });

  it('reports a rejected account creation', async () => {
    mockExecute.mockRejectedValue(new Error('Duplicate account'));
    render(<AddAuctionAccountPage />);

    goToReview();
    fireEvent.click(screen.getByRole('button', { name: 'Link Account' }));

    expect(await screen.findByText('Duplicate account')).toBeInTheDocument();
    expect(screen.getByText('Account setup stopped')).toBeInTheDocument();
  });

  it('shows the request error and locks the wizard while posting', () => {
    mockPostState = { execute: mockExecute, loading: true, error: 'Account limit reached' };
    render(<AddAuctionAccountPage />);

    expect(screen.getByText('Account limit reached')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next Step' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });
});
