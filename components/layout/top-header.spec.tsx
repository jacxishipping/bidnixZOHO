import { fireEvent, render, screen } from '@testing-library/react';

import { TopHeader } from './top-header';

type MockUser = { name?: string; email?: string; role?: string };

const mockPush = jest.fn();
const mockLogout = jest.fn();
const mockUseGet = jest.fn();
const mockOnMenuClick = jest.fn();
let mockUser: MockUser | undefined = {
  name: 'Jane Doe',
  email: 'jane@example.com',
  role: 'admin',
};

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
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

jest.mock('@/hooks/useApi', () => ({
  useGet: (...args: unknown[]) => mockUseGet(...args),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: { user?: MockUser; logout: () => void }) => unknown) =>
    selector({ user: mockUser, logout: mockLogout }),
}));

function renderHeader() {
  return render(<TopHeader onMenuClick={mockOnMenuClick} />);
}

function typeSearch(value: string) {
  const input = screen.getByRole('textbox', { name: 'Search workspace' });
  fireEvent.change(input, { target: { value } });
  return input;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { name: 'Jane Doe', email: 'jane@example.com', role: 'admin' };
  mockUseGet.mockReturnValue({ data: { total: 3 } });
});

describe('TopHeader', () => {
  it('shows the signed-in user and the unread alert badge', () => {
    renderHeader();

    expect(screen.getByRole('link', { name: 'Jane Doe' })).toHaveAttribute('href', '/profile');
    expect(screen.getByRole('link', { name: 'Alerts, 3 unread' })).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith('/notifications?limit=1&offset=0&unreadOnly=true');
  });

  it('caps the badge at 99+ and hides it when everything is read', () => {
    mockUseGet.mockReturnValue({ data: { total: 150 } });
    const { unmount } = renderHeader();
    expect(screen.getByText('99+')).toBeInTheDocument();
    unmount();

    mockUseGet.mockReturnValue({ data: { total: 0 } });
    renderHeader();
    expect(screen.getByRole('link', { name: 'Alerts' })).toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('skips the notifications request without a user', () => {
    mockUser = undefined;
    renderHeader();

    expect(mockUseGet).toHaveBeenCalledWith(null);
    expect(screen.getByRole('link', { name: 'Account' })).toBeInTheDocument();
  });

  it('falls back from name to email to a generic account label', () => {
    mockUser = { email: 'jane@example.com', role: 'admin' };
    const { unmount } = renderHeader();
    expect(screen.getByRole('link', { name: 'jane@example.com' })).toBeInTheDocument();
    unmount();

    mockUser = {};
    renderHeader();
    expect(screen.getByRole('link', { name: 'Account' })).toBeInTheDocument();
  });

  it('only suggests search categories the role can access', () => {
    mockUser = { role: 'customer' };
    renderHeader();
    typeSearch('accord');

    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual(['My Vehicles: accord', 'My Bids: accord']);
  });

  it('lists every category for admins and keeps the query in the label', () => {
    renderHeader();
    typeSearch('  honda  ');

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(4);
    expect(options[0]).toHaveTextContent('Vehicles: honda');
  });

  it('does not open the dropdown for blank queries or on focus without one', () => {
    renderHeader();
    const input = screen.getByRole('textbox', { name: 'Search workspace' });

    fireEvent.focus(input);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: '   ' } });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('navigates to the first category on Enter and encodes the query', () => {
    renderHeader();
    const input = typeSearch('accord sport');

    fireEvent.keyDown(input, { key: 'Enter' });

    expect(mockPush).toHaveBeenCalledWith('/vehicles?search=accord%20sport');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveValue('');
  });

  it('moves the focused option with the arrow keys and navigates to it', () => {
    renderHeader();
    const input = typeSearch('accord');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    const options = screen.getAllByRole('option');
    expect(options[1]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockPush).toHaveBeenCalledWith('/vehicles?search=accord');
  });

  it('does not move past the ends of the list', () => {
    renderHeader();
    const input = typeSearch('accord');

    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');

    for (let step = 0; step < 10; step += 1) {
      fireEvent.keyDown(input, { key: 'ArrowDown' });
    }
    const options = screen.getAllByRole('option');
    expect(options[options.length - 1]).toHaveAttribute('aria-selected', 'true');
  });

  it('closes the dropdown on Escape and on an outside click', () => {
    renderHeader();
    const input = typeSearch('accord');

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'honda' } });
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('navigates from a clicked suggestion', () => {
    renderHeader();
    typeSearch('accord');

    fireEvent.mouseDown(screen.getByRole('option', { name: /Bids: accord/ }));

    expect(mockPush).toHaveBeenCalledWith('/bids?search=accord');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('wires the mobile menu and logout buttons', () => {
    renderHeader();

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    expect(mockOnMenuClick).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });
});
