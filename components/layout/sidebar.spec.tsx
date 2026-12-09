import { fireEvent, render, screen, within } from '@testing-library/react';

import { Sidebar } from './sidebar';

const mockPathname = jest.fn();
const mockToggleSidebar = jest.fn();
const mockOnMobileClose = jest.fn();
let mockSidebarCollapsed = false;
let mockRole: string | undefined = 'admin';

jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname(),
}));

jest.mock('next/link', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return {
    __esModule: true,
    default: ({
      href,
      children,
      ...rest
    }: {
      href: string;
      children?: React.ReactNode;
    } & React.AnchorHTMLAttributes<HTMLAnchorElement>) =>
      React.createElement('a', { href, ...rest }, children),
  };
});

jest.mock('@/store/ui-store', () => ({
  useUiStore: () => ({
    sidebarCollapsed: mockSidebarCollapsed,
    toggleSidebar: mockToggleSidebar,
  }),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: { user?: { role?: string } }) => unknown) =>
    selector({ user: mockRole ? { role: mockRole } : undefined }),
}));

function renderSidebar(mobileOpen = false) {
  return render(<Sidebar mobileOpen={mobileOpen} onMobileClose={mockOnMobileClose} />);
}

function getAsides(container: HTMLElement) {
  const [mobile, desktop] = Array.from(container.querySelectorAll('aside'));
  return { mobile: mobile as HTMLElement, desktop: desktop as HTMLElement };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPathname.mockReturnValue('/dashboard');
  mockSidebarCollapsed = false;
  mockRole = 'admin';
});

describe('Sidebar', () => {
  it('shows admin-only routes to admins and hides dealer-only ones', () => {
    mockRole = 'admin';
    renderSidebar();

    expect(screen.getByRole('link', { name: 'Dealers' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Operations' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Diagnostics' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Live Auctions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Auction Accounts' })).not.toBeInTheDocument();
  });

  it('shows dealer routes without admin sections', () => {
    mockRole = 'dealer';
    renderSidebar();

    expect(screen.getByRole('link', { name: 'Live Auctions' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Auction Accounts' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Broker Access' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Operations' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Dealers' })).not.toBeInTheDocument();
  });

  it('shows broker and customer specific navigation', () => {
    mockRole = 'broker';
    const { unmount } = renderSidebar();
    expect(screen.getByRole('link', { name: 'Control Center' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Customers' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Brokers' })).not.toBeInTheDocument();
    unmount();

    mockRole = 'customer';
    renderSidebar();
    expect(screen.getByRole('link', { name: 'My Desk' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My Bids' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My Purchases' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Overview' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Live Auctions' })).not.toBeInTheDocument();
  });

  it('renders no navigation when the role is unknown', () => {
    mockRole = undefined;
    renderSidebar();

    expect(screen.queryByRole('link', { name: 'Overview' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Monitoring/ })).not.toBeInTheDocument();
  });

  it('orders groups and marks the active route, including nested paths', () => {
    mockPathname.mockReturnValue('/bids/42');
    renderSidebar();

    const groupHeaders = screen
      .getAllByRole('button', { name: /^(Monitoring|Transactions|Users|Accounts|Personal|Admin)/ })
      .map((header) => header.textContent);
    expect(groupHeaders[0]).toMatch(/^Monitoring/);
    expect(groupHeaders[1]).toMatch(/^Transactions/);

    expect(screen.getByRole('link', { name: 'Pre-bids & Bids' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current');
  });

  it('collapses and re-expands a navigation group', () => {
    mockPathname.mockReturnValue('/invoices');
    renderSidebar();

    const monitoring = screen.getByRole('button', { name: /Monitoring/ });
    expect(monitoring).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(monitoring);
    expect(monitoring).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'Overview' })).not.toBeInTheDocument();

    fireEvent.click(monitoring);
    expect(monitoring).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Overview' })).toBeInTheDocument();
  });

  it('re-opens the group that contains the current route', () => {
    mockPathname.mockReturnValue('/invoices');
    const { rerender } = renderSidebar();
    fireEvent.click(screen.getByRole('button', { name: /Monitoring/ }));
    expect(screen.queryByRole('link', { name: 'Analytics' })).not.toBeInTheDocument();

    mockPathname.mockReturnValue('/analytics');
    rerender(<Sidebar onMobileClose={mockOnMobileClose} />);

    expect(screen.getByRole('button', { name: /Monitoring/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByRole('link', { name: 'Analytics' })).toHaveAttribute('aria-current', 'page');
  });

  it('collapses the desktop rail and toggles it back', () => {
    const { rerender } = renderSidebar();

    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(mockToggleSidebar).toHaveBeenCalledTimes(1);

    mockSidebarCollapsed = true;
    rerender(<Sidebar onMobileClose={mockOnMobileClose} />);

    expect(screen.queryByRole('button', { name: /Monitoring/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Collapse sidebar' })).not.toBeInTheDocument();
    expect(screen.getByTitle('Overview')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(mockToggleSidebar).toHaveBeenCalledTimes(2);
  });

  it('renders the mobile drawer with quick access routes and closes from its controls', () => {
    mockRole = 'customer';
    const { container } = renderSidebar(true);
    const { mobile } = getAsides(container);
    const drawer = within(mobile);

    expect(drawer.getByText('Quick access')).toBeInTheDocument();
    expect(drawer.getByRole('link', { name: 'Saved Searches' })).toBeInTheDocument();
    expect(drawer.getByRole('link', { name: 'My Bids' })).toBeInTheDocument();
    expect(drawer.queryByRole('button', { name: /Transactions/ })).not.toBeInTheDocument();

    fireEvent.click(drawer.getByRole('button', { name: 'Close navigation' }));
    expect(mockOnMobileClose).toHaveBeenCalledTimes(1);

    fireEvent.click(drawer.getByRole('link', { name: 'Profile' }));
    expect(mockOnMobileClose).toHaveBeenCalledTimes(2);
  });

  it('closes the mobile drawer from the backdrop', () => {
    const { container } = renderSidebar(true);

    fireEvent.click(container.firstElementChild!);

    expect(mockOnMobileClose).toHaveBeenCalledTimes(1);
  });

  it('hides the mobile drawer from assistive technology when closed', () => {
    const { container } = renderSidebar(false);
    const { mobile } = getAsides(container);

    expect(mobile).toHaveAttribute('aria-hidden', 'true');
    expect(within(mobile).queryByRole('link', { name: 'Overview' })).not.toBeInTheDocument();
  });
});
