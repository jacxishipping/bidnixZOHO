import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { CreateDealerModal } from './create-dealer-modal';

const owners = [
  { id: 'owner-1', name: 'Ada Dealer', email: 'ada@example.com', role: 'dealer' },
  { id: 'owner-2', name: 'Grace Dealer', email: 'grace@example.com', role: 'dealer' },
];

function renderModal(overrides: Partial<React.ComponentProps<typeof CreateDealerModal>> = {}) {
  const onClose = jest.fn();
  const onSubmit = jest.fn().mockResolvedValue(undefined);

  const result = render(
    <CreateDealerModal open onClose={onClose} owners={owners} onSubmit={onSubmit} {...overrides} />,
  );

  return { ...result, onClose, onSubmit };
}

describe('CreateDealerModal', () => {
  it('renders nothing while closed', () => {
    const { container } = renderModal({ open: false });

    expect(container).toBeEmptyDOMElement();
  });

  it('submits the trimmed dealer and owner values and closes', async () => {
    const { onClose, onSubmit } = renderModal();

    expect(screen.getByText('Create Dealer', { selector: 'h2' })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Dealer name'), { target: { value: '  Acme  ' } });
    fireEvent.change(screen.getByPlaceholderText('Owner name'), {
      target: { value: ' Ada ' },
    });
    fireEvent.change(screen.getByPlaceholderText('Owner email'), {
      target: { value: ' ada@example.com ' },
    });
    fireEvent.change(screen.getByPlaceholderText('Owner password'), {
      target: { value: ' secret123 ' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create Dealer' }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: 'Acme',
        ownerName: 'Ada',
        ownerEmail: 'ada@example.com',
        ownerPassword: ' secret123 ',
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('disables both actions and shows progress while submitting', () => {
    renderModal({ submitting: true });

    expect(screen.getByRole('button', { name: 'Creating...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });

  it('cancels without submitting', () => {
    const { onClose, onSubmit } = renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('prefills the edit form and submits the selected owner', async () => {
    const { onClose, onSubmit } = renderModal({
      mode: 'edit',
      initialValues: {
        name: 'Acme',
        ownerId: 'owner-2',
        ownerName: '',
        ownerEmail: '',
        ownerPassword: '',
      },
    });

    expect(screen.getByText('Edit Dealer', { selector: 'h2' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Acme')).toBeInTheDocument();
    expect(screen.getByLabelText('Dealer owner')).toHaveValue('owner-2');
    expect(screen.getByText('Grace Dealer (grace@example.com)')).toBeInTheDocument();
    expect(
      screen.getByText('Select an existing dealer-role user as the account owner.'),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Dealer owner'), { target: { value: 'owner-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({ name: 'Acme', ownerId: 'owner-1' }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows the loading owner option and disables the edit form', () => {
    renderModal({ mode: 'edit', owners: [], ownersLoading: true });

    expect(screen.getByRole('option', { name: 'Loading owners...' })).toBeInTheDocument();
    expect(screen.getByLabelText('Dealer owner')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled();
  });

  it('explains that no owner accounts exist and blocks the edit submit', () => {
    renderModal({ mode: 'edit', owners: [] });

    expect(screen.getByText('No dealer-owner accounts are available yet.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled();
  });

  it('shows the saving label while an edit is submitted', () => {
    renderModal({ mode: 'edit', submitting: true });

    expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled();
  });
});
