import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SettingsPage from './page';

const mockUser = jest.fn();

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: { user: unknown }) => unknown) => selector({ user: mockUser() }),
}));

jest.mock('@/components/layout/app-shell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/components/settings/auction-accounts-tab', () => ({
  AuctionAccountsTab: () => <div>Auction accounts tab</div>,
}));

jest.mock('@/components/settings/notifications-tab', () => ({
  NotificationsTab: () => <div>Notifications tab</div>,
}));

jest.mock('@/components/settings/users-tab', () => ({
  UsersTab: () => <div>Users tab</div>,
}));

function setUser(user: { role: string } | null) {
  mockUser.mockReturnValue(user);
}

describe('SettingsPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows only notifications for a regular user', () => {
    setUser({ role: 'broker' });

    render(<SettingsPage />);

    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByText('Manage users and roles.')).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(1);
    expect(screen.getByRole('tab', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByText('Notifications tab')).toBeInTheDocument();
  });

  it('shows user management and notifications for an admin', () => {
    setUser({ role: 'admin' });

    render(<SettingsPage />);

    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(screen.getByRole('tab', { name: 'User Management' })).toBeInTheDocument();
    expect(screen.getByText('Users tab')).toBeInTheDocument();
    expect(screen.queryByText('Auction accounts tab')).not.toBeInTheDocument();
  });

  it('shows dealer-specific tabs, title and description', () => {
    setUser({ role: 'dealer' });

    render(<SettingsPage />);

    expect(screen.getByRole('heading', { name: 'Dealership Settings' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Manage your dealership auction platform integrations and review connected account health.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Auction Accounts' })).toBeInTheDocument();
    expect(screen.getByText('Auction accounts tab')).toBeInTheDocument();
  });

  it('switches tabs on click', async () => {
    const user = userEvent.setup();
    setUser({ role: 'admin' });

    render(<SettingsPage />);

    expect(screen.getByText('Users tab')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Notifications' }));

    expect(screen.getByText('Notifications tab')).toBeInTheDocument();
    expect(screen.queryByText('Users tab')).not.toBeInTheDocument();
  });

  it('moves between tabs with the keyboard', async () => {
    const user = userEvent.setup();
    setUser({ role: 'dealer' });

    render(<SettingsPage />);

    screen.getByRole('tab', { name: 'Auction Accounts' }).focus();
    await user.keyboard('{ArrowRight}');

    expect(screen.getByText('Notifications tab')).toBeInTheDocument();
  });

  it('falls back to the first available tab when the role changes', () => {
    setUser({ role: 'admin' });
    const { rerender } = render(<SettingsPage />);

    expect(screen.getByText('Users tab')).toBeInTheDocument();

    setUser({ role: 'broker' });
    rerender(<SettingsPage />);

    expect(screen.getByText('Notifications tab')).toBeInTheDocument();
    expect(screen.queryByText('Users tab')).not.toBeInTheDocument();
  });
});
