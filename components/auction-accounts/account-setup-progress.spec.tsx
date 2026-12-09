import { render, screen } from '@testing-library/react';

import { AccountSetupProgress } from './account-setup-progress';

function renderProgress(
  overrides: Partial<React.ComponentProps<typeof AccountSetupProgress>> = {},
) {
  return render(
    <AccountSetupProgress
      status="saving"
      platform="copart"
      email="dealer@example.com"
      dealerName="Acme Motors"
      {...overrides}
    />,
  );
}

describe('AccountSetupProgress', () => {
  it('shows the saving state for a Copart account', () => {
    renderProgress();

    expect(screen.getByText('Adding auction account')).toBeInTheDocument();
    expect(
      screen.getByText('COPART account for Acme Motors · dealer@example.com'),
    ).toBeInTheDocument();
    expect(screen.getByText('45%')).toBeInTheDocument();
    expect(
      screen.getByRole('progressbar', { name: 'Auction account setup progress' }),
    ).toHaveAttribute('aria-valuenow', '45');
    expect(screen.getByText('Encrypting and saving the auction login.')).toBeInTheDocument();
    expect(
      screen.getByText('A browser session will verify login and collect account health.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Session details')).toBeInTheDocument();
  });

  it('shows the saved Copart state with browser verification pending', () => {
    renderProgress({ status: 'saved' });

    expect(screen.getByText('Account setup in progress')).toBeInTheDocument();
    expect(screen.getByText('85%')).toBeInTheDocument();
    expect(
      screen.getByText('Encrypted credentials were saved to the account.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Browser verification has started in the background.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Copart verification')).toBeInTheDocument();
  });

  it('completes the flow for a non-Copart platform', () => {
    renderProgress({ status: 'saved', platform: 'IAAI' });

    expect(
      screen.getByText('IAAI account for Acme Motors · dealer@example.com'),
    ).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText('Account ready')).toBeInTheDocument();
    expect(
      screen.getByText('The account can now be assigned and used in dealer workflows.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Stored account')).toBeInTheDocument();
  });

  it('reports a failed setup with its message', () => {
    renderProgress({ status: 'failed', message: 'Invalid auction credentials' });

    expect(screen.getByText('Account setup stopped')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText('Invalid auction credentials')).toHaveClass('text-danger');
    expect(screen.getByText('Copart verification')).toBeInTheDocument();
    expect(
      screen.queryByText('Browser verification has started in the background.'),
    ).not.toBeInTheDocument();
  });

  it('falls back to placeholder dealer and email values', () => {
    renderProgress({ dealerName: null, email: '' });

    expect(
      screen.getByText('COPART account for selected dealer · pending email'),
    ).toBeInTheDocument();
  });

  it('omits the message when none is provided and keeps custom classes', () => {
    const { container } = renderProgress({ className: 'mt-6', message: null });

    expect(container.firstChild).toHaveClass('mt-6');
    expect(container.querySelectorAll('p').length).toBeGreaterThan(0);
    expect(screen.queryByText('Invalid auction credentials')).not.toBeInTheDocument();
  });

  it('marks the active step with a spinner and the failed step with an alert', () => {
    const { container, rerender } = renderProgress();

    expect(container.querySelector('.animate-spin')).not.toBeNull();

    rerender(<AccountSetupProgress status="failed" platform="copart" email="dealer@example.com" />);
    expect(container.querySelector('.animate-spin')).toBeNull();
    expect(container.querySelector('.text-danger')).not.toBeNull();
  });
});
