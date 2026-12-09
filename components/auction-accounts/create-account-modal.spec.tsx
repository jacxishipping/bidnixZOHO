import { act, fireEvent, render, screen } from '@testing-library/react';

import { get } from '@/lib/api';
import { useGet, usePost } from '@/hooks/useApi';

import { CreateAccountModal } from './create-account-modal';

jest.mock('@/hooks/useApi', () => ({
  useGet: jest.fn(),
  usePost: jest.fn(),
}));
jest.mock('@/lib/api', () => ({ get: jest.fn() }));
jest.mock('@/components/auction-accounts/account-setup-progress', () => ({
  AccountSetupProgress: ({ status, message }: { status: string; message: string }) => (
    <div data-testid="setup-progress">{`${status}: ${message}`}</div>
  ),
}));

type SetupStatusResponse = { setupStatus: string; setupLastError: string | null };

const execute = jest.fn();
const reset = jest.fn();
const onClose = jest.fn();
const onSuccess = jest.fn();

function mockDealers(dealers: { id: string; name: string }[]) {
  (useGet as jest.Mock).mockReturnValue({ data: { data: dealers } });
}

function renderModal(open = true) {
  return render(<CreateAccountModal open={open} onClose={onClose} onSuccess={onSuccess} />);
}

async function fillCredentials(email = 'buyer@example.com', password = 'secret') {
  fireEvent.change(screen.getByPlaceholderText('buyer@example.com'), { target: { value: email } });
  fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: password } });
}

async function advanceToReview() {
  fireEvent.click(screen.getByRole('button', { name: 'Next Step' }));
  await fillCredentials();
  fireEvent.click(screen.getByRole('button', { name: 'Next Step' }));
}

describe('CreateAccountModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDealers([{ id: 'dealer-1', name: 'Dealer One' }]);
    (usePost as jest.Mock).mockReturnValue({ execute, loading: false, error: null, reset });
    execute.mockResolvedValue({ id: 'account-1', platform: 'copart' });
    (get as jest.Mock).mockResolvedValue({ setupStatus: 'succeeded', setupLastError: null });
  });

  it('renders nothing while closed and does not fetch dealers', () => {
    const { container } = renderModal(false);

    expect(container).toBeEmptyDOMElement();
    expect(useGet).toHaveBeenCalledWith(null);
  });

  it('auto-selects the only dealership and walks to the review step', () => {
    renderModal();

    expect(useGet).toHaveBeenCalledWith('/dealers?limit=100');
    expect(screen.getByRole('combobox')).toHaveValue('dealer-1');

    fireEvent.click(screen.getByRole('button', { name: 'Next Step' }));
    fireEvent.change(screen.getByPlaceholderText('buyer@example.com'), {
      target: { value: 'Buyer@Example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next Step' }));

    expect(screen.getByText('Review Account Setup')).toBeInTheDocument();
    expect(screen.getByText('Dealer One')).toBeInTheDocument();
    expect(screen.getByText('COPART')).toBeInTheDocument();
    expect(screen.getByText('Buyer@Example.com')).toBeInTheDocument();
  });

  it('blocks advancing without a dealership', () => {
    mockDealers([
      { id: 'dealer-1', name: 'Dealer One' },
      { id: 'dealer-2', name: 'Dealer Two' },
    ]);
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Next Step' }));

    expect(
      screen.getByText('Select an owner dealership before moving to the next step.'),
    ).toBeInTheDocument();
  });

  it('blocks advancing without credentials', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Next Step' }));

    fireEvent.click(screen.getByRole('button', { name: 'Next Step' }));
    expect(screen.getByText('Enter the auction login email to continue.')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('buyer@example.com'), {
      target: { value: 'buyer@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Next Step' }));
    expect(screen.getByText('Enter the auction login password to continue.')).toBeInTheDocument();
  });

  it('shows hook errors from the create request', () => {
    (usePost as jest.Mock).mockReturnValue({
      execute,
      loading: false,
      error: 'Email already in use',
      reset,
    });
    renderModal();

    expect(screen.getByText('Email already in use')).toBeInTheDocument();
  });

  it('creates a non-Copart account without polling setup status', async () => {
    execute.mockResolvedValue({ id: 'account-1', platform: 'iaai' });
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'IAAI' }));
    await advanceToReview();

    fireEvent.click(screen.getByRole('button', { name: 'Link Account' }));

    expect(await screen.findByTestId('setup-progress')).toHaveTextContent(/^saved:/);
    expect(execute).toHaveBeenCalledWith({
      dealerId: 'dealer-1',
      platform: 'iaai',
      email: 'buyer@example.com',
      password: 'secret',
      status: 'active',
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(get).not.toHaveBeenCalled();
  });

  it('polls Copart setup status and locks the dialog until it succeeds', async () => {
    let resolveSetup: ((value: SetupStatusResponse) => void) | undefined;
    (get as jest.Mock).mockImplementation(
      () =>
        new Promise<SetupStatusResponse>((resolve) => {
          resolveSetup = resolve;
        }),
    );
    const { container } = renderModal();
    await advanceToReview();

    fireEvent.click(screen.getByRole('button', { name: 'Link Account' }));

    expect(await screen.findByText(/Waiting for Copart verification/)).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/auction-accounts/account-1/setup-status');

    fireEvent.click(container.firstChild as HTMLElement);
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      resolveSetup?.({ setupStatus: 'succeeded', setupLastError: null });
    });

    expect(await screen.findByTestId('setup-progress')).toHaveTextContent(/^saved:/);

    fireEvent.click(container.firstChild as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('reports a failed Copart verification with the upstream error', async () => {
    (get as jest.Mock).mockResolvedValue({
      setupStatus: 'failed',
      setupLastError: 'Invalid Copart credentials',
    });
    renderModal();
    await advanceToReview();

    fireEvent.click(screen.getByRole('button', { name: 'Link Account' }));

    const progress = await screen.findByTestId('setup-progress');
    expect(progress).toHaveTextContent('failed: Invalid Copart credentials');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('reports a create failure without polling', async () => {
    execute.mockRejectedValue(new Error('Dealer is suspended'));
    renderModal();
    await advanceToReview();

    fireEvent.click(screen.getByRole('button', { name: 'Link Account' }));

    const progress = await screen.findByTestId('setup-progress');
    expect(progress).toHaveTextContent('failed: Dealer is suspended');
    expect(get).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
