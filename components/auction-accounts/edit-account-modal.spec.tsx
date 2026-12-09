import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { EditAccountModal } from './edit-account-modal';

const mockExecute = jest.fn();
const mockUsePatch = jest.fn();
let mockPatchState: { execute: jest.Mock; loading: boolean; error: string | null } = {
  execute: mockExecute,
  loading: false,
  error: null,
};

jest.mock('@/hooks/useApi', () => ({
  usePatch: (...args: unknown[]) => mockUsePatch(...args),
}));

const account = {
  id: 'acct-1',
  platform: 'copart',
  email: 'buyer@example.com',
  status: 'active',
};

function renderModal(overrides: Partial<React.ComponentProps<typeof EditAccountModal>> = {}) {
  const onClose = jest.fn();
  const onSuccess = jest.fn();

  const result = render(
    <EditAccountModal
      open
      account={account}
      onClose={onClose}
      onSuccess={onSuccess}
      {...overrides}
    />,
  );

  return { ...result, onClose, onSuccess };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPatchState = { execute: mockExecute, loading: false, error: null };
  mockUsePatch.mockImplementation(() => mockPatchState);
  mockExecute.mockResolvedValue(undefined);
});

describe('EditAccountModal', () => {
  it('renders nothing while closed or without an account', () => {
    const { container, rerender } = renderModal({ open: false });
    expect(container).toBeEmptyDOMElement();

    rerender(<EditAccountModal open onClose={jest.fn()} onSuccess={jest.fn()} account={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('prefills the account values and targets the account endpoint', () => {
    renderModal();

    expect(screen.getByText('Edit Auction Account')).toBeInTheDocument();
    expect(screen.getByDisplayValue('buyer@example.com')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Active')).toBeInTheDocument();
    expect(mockUsePatch).toHaveBeenCalledWith('/auction-accounts/acct-1');
  });

  it('falls back to Copart and active when the account has no platform or status', () => {
    renderModal({ account: { id: 'acct-2', platform: null, email: null, status: null } });

    expect(mockUsePatch).toHaveBeenCalledWith('/auction-accounts/acct-2');
    expect(screen.getByDisplayValue('Active')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copart' })).toHaveClass('text-gold');
  });

  it('submits the edited values with a new password when one is entered', async () => {
    const { onClose, onSuccess } = renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'IAAI' }));
    fireEvent.change(screen.getByDisplayValue('Active'), { target: { value: 'suspended' } });
    fireEvent.change(screen.getByDisplayValue('buyer@example.com'), {
      target: { value: 'new@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Leave blank to keep unchanged'), {
      target: { value: 'new-secret' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() =>
      expect(mockExecute).toHaveBeenCalledWith({
        platform: 'iaai',
        email: 'new@example.com',
        status: 'suspended',
        password: 'new-secret',
      }),
    );
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('omits the password when it is left blank', async () => {
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() =>
      expect(mockExecute).toHaveBeenCalledWith({
        platform: 'copart',
        email: 'buyer@example.com',
        status: 'active',
      }),
    );
  });

  it('keeps the modal open when the update fails', async () => {
    mockExecute.mockRejectedValue(new Error('Update failed'));
    const { onClose, onSuccess } = renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(mockExecute).toHaveBeenCalled());
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows the hook error and the saving state', () => {
    mockPatchState = { execute: mockExecute, loading: true, error: 'Platform is required' };
    renderModal();

    expect(screen.getByText('Platform is required')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Saving/ })).toBeDisabled();
  });

  it('closes from the backdrop but not from clicks inside the dialog', () => {
    const { onClose, container } = renderModal();
    const backdrop = container.firstChild as HTMLElement;
    const card = backdrop.firstElementChild as HTMLElement;

    fireEvent.click(card);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes from the icon button', () => {
    const { onClose } = renderModal();

    fireEvent.click(screen.getByRole('button', { name: '' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('resets the form when a different account is opened', () => {
    const { rerender } = renderModal();

    rerender(
      <EditAccountModal
        open
        account={{ id: 'acct-9', platform: 'iaai', email: 'other@example.com', status: 'inactive' }}
        onClose={jest.fn()}
        onSuccess={jest.fn()}
      />,
    );

    expect(screen.getByDisplayValue('other@example.com')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Inactive')).toBeInTheDocument();
    expect(mockUsePatch).toHaveBeenLastCalledWith('/auction-accounts/acct-9');
  });
});
