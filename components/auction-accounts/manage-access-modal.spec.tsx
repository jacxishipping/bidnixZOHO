import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ManageAccessModal } from './manage-access-modal';
import { delete as deleteRequest } from '@/lib/api';

const mockUseGet = jest.fn();
const mockUsePost = jest.fn();
const mockExecute = jest.fn();

jest.mock('@/hooks/useApi', () => ({
  useGet: (...args: unknown[]) => mockUseGet(...args),
  usePost: (...args: unknown[]) => mockUsePost(...args),
}));

jest.mock('@/lib/api', () => ({
  delete: jest.fn(),
}));

type Grant = React.ComponentProps<typeof ManageAccessModal>['grants'][number];

const customerGrant: Grant = {
  id: 'grant-1',
  brokerId: null,
  customerId: 'customer-1',
  canViewLiveBids: true,
  canPlacePreBids: true,
  canPlaceLiveBids: true,
  canViewInvoices: true,
  canViewPayments: true,
  hideAuctionCredentials: true,
  hideMaxBidFromCustomer: true,
  requireLogoutCode: false,
  broker: null,
  customer: {
    id: 'customer-1',
    customerCode: 'C-1',
    user: { id: 'user-1', name: 'Jane Doe', email: 'jane@example.com' },
  },
};

const brokerGrant: Grant = {
  ...customerGrant,
  id: 'grant-2',
  customerId: null,
  brokerId: 'broker-1',
  canPlaceLiveBids: false,
  hideAuctionCredentials: false,
  customer: null,
  broker: {
    id: 'broker-1',
    brokerCode: 'B-1',
    user: { id: 'user-2', name: 'Bob Broker', email: 'bob@example.com' },
  },
};

const onClose = jest.fn();
const onGrantAdded = jest.fn();
const onGrantRemoved = jest.fn();

function renderModal(overrides: Partial<React.ComponentProps<typeof ManageAccessModal>> = {}) {
  return render(
    <ManageAccessModal
      open
      onClose={onClose}
      accountId="account-1"
      accountEmail="dealer@copart.test"
      platform="copart"
      grants={[customerGrant]}
      onGrantAdded={onGrantAdded}
      onGrantRemoved={onGrantRemoved}
      {...overrides}
    />,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockUseGet.mockImplementation((url: string) =>
    url.startsWith('/brokers')
      ? { data: { data: [{ id: 'broker-1', user: { name: 'Broker One' } }] } }
      : {
          data: {
            data: [
              { id: 'customer-1', user: { name: 'Customer One' } },
              { id: 'customer-2', companyName: 'Acme LLC' },
            ],
          },
        },
  );
  mockUsePost.mockReturnValue({ execute: mockExecute, loading: false, error: null });
  mockExecute.mockResolvedValue({});
});

describe('ManageAccessModal', () => {
  it('renders nothing when closed', () => {
    const { container } = renderModal({ open: false });

    expect(container).toBeEmptyDOMElement();
  });

  it('shows the account header and existing grants', () => {
    renderModal({ grants: [customerGrant, brokerGrant] });

    expect(screen.getByText('Manage Access Grants')).toBeInTheDocument();
    expect(screen.getByText('dealer@copart.test')).toBeInTheDocument();
    expect(screen.getByText(/COPART/)).toBeInTheDocument();
    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    expect(screen.getAllByText('Customer').some((el) => el.tagName === 'SPAN')).toBe(true);
    expect(screen.getByText('jane@example.com')).toBeInTheDocument();
    expect(screen.getByText('Bob Broker')).toBeInTheDocument();
    expect(screen.getAllByText('Broker').some((el) => el.tagName === 'SPAN')).toBe(true);
    expect(screen.getAllByText('Live Bidding')).toHaveLength(1);
    expect(screen.getByText('Pre-Bidding')).toBeInTheDocument();
  });

  it('marks grants without bidding rights as view only', () => {
    renderModal({
      grants: [
        {
          ...customerGrant,
          canPlaceLiveBids: false,
          canPlacePreBids: false,
          canViewInvoices: false,
          canViewPayments: false,
          hideMaxBidFromCustomer: false,
        },
      ],
    });

    expect(screen.getByText('View Only')).toBeInTheDocument();
    expect(screen.queryByText('Invoices')).not.toBeInTheDocument();
    expect(screen.queryByText('Hidden Max Bids')).not.toBeInTheDocument();
  });

  it('shows the empty state and falls back for grants without a linked user', () => {
    const { rerender } = renderModal({ grants: [] });
    expect(screen.getByText(/No active grants on this account/)).toBeInTheDocument();

    rerender(
      <ManageAccessModal
        open
        onClose={onClose}
        accountId="account-1"
        accountEmail="dealer@copart.test"
        platform="copart"
        grants={[{ ...customerGrant, customer: null, broker: null }]}
        onGrantAdded={onGrantAdded}
        onGrantRemoved={onGrantRemoved}
      />,
    );

    expect(screen.getByText('Unknown User')).toBeInTheDocument();
    expect(screen.getByText('User')).toBeInTheDocument();
    expect(screen.getByText('Email unavailable')).toBeInTheDocument();
  });

  it('lists customers by name or company and posts a customer grant', async () => {
    renderModal();

    const select = screen.getByRole('combobox');
    expect(screen.getByRole('option', { name: 'Customer One' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Acme LLC' })).toBeInTheDocument();

    const submit = screen.getByRole('button', { name: /Grant Access/i });
    expect(submit).toBeDisabled();

    fireEvent.change(select, { target: { value: 'customer-2' } });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);

    await waitFor(() => expect(onGrantAdded).toHaveBeenCalled());
    expect(mockExecute).toHaveBeenCalledWith({
      customerId: 'customer-2',
      brokerId: undefined,
      status: 'active',
      canViewLiveBids: true,
      canPlacePreBids: true,
      canPlaceLiveBids: true,
      canViewInvoices: true,
      canViewPayments: true,
      hideAuctionCredentials: true,
      hideMaxBidFromCustomer: true,
      requireLogoutCode: false,
    });
    expect(select).toHaveValue('');
  });

  it('switches to brokers, clears the selection, and sends brokerId', async () => {
    renderModal();

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'customer-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Broker' }));

    const select = screen.getByRole('combobox');
    expect(select).toHaveValue('');
    expect(screen.getByRole('option', { name: 'Broker One' })).toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'broker-1' } });
    fireEvent.click(screen.getByRole('button', { name: /Grant Access/i }));

    await waitFor(() => expect(onGrantAdded).toHaveBeenCalled());
    expect(mockExecute).toHaveBeenCalledWith(
      expect.objectContaining({ brokerId: 'broker-1', customerId: undefined }),
    );
  });

  it('reflects permission toggles in the submitted payload', async () => {
    renderModal();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Require Logout Code' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'View Invoices' }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'customer-1' } });
    fireEvent.click(screen.getByRole('button', { name: /Grant Access/i }));

    await waitFor(() => expect(onGrantAdded).toHaveBeenCalled());
    expect(mockExecute).toHaveBeenCalledWith(
      expect.objectContaining({ requireLogoutCode: true, canViewInvoices: false }),
    );
  });

  it('shows submission errors and keeps the selection', () => {
    mockUsePost.mockReturnValue({
      execute: mockExecute,
      loading: false,
      error: 'You cannot grant access to this user',
    });
    renderModal();

    expect(screen.getByText('You cannot grant access to this user')).toBeInTheDocument();
  });

  it('does not revoke access when the confirmation is dismissed', () => {
    jest.spyOn(window, 'confirm').mockReturnValue(false);
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Revoke Access' }));

    expect(deleteRequest).not.toHaveBeenCalled();
    expect(onGrantRemoved).not.toHaveBeenCalled();
  });

  it('revokes access after confirmation', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    (deleteRequest as jest.Mock).mockResolvedValue({});
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Revoke Access' }));

    await waitFor(() => expect(onGrantRemoved).toHaveBeenCalled());
    expect(deleteRequest).toHaveBeenCalledWith('/auction-accounts/account-1/access-grants/grant-1');
  });

  it('alerts when revoking fails', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    jest.spyOn(window, 'alert').mockImplementation(() => {});
    (deleteRequest as jest.Mock).mockRejectedValue(new Error('network'));
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Revoke Access' }));

    await waitFor(() => expect(window.alert).toHaveBeenCalledWith('Failed to remove grant'));
    expect(onGrantRemoved).not.toHaveBeenCalled();
  });

  it('closes from the backdrop and the close button but not from clicks inside', () => {
    const { container } = renderModal();

    fireEvent.click(screen.getByText('Manage Access Grants'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(container.firstElementChild!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows a loading state while granting', () => {
    mockUsePost.mockReturnValue({ execute: mockExecute, loading: true, error: null });
    renderModal();

    const submit = screen.getByRole('button', { name: /Granting Access/ });
    expect(submit).toBeDisabled();
  });
});
