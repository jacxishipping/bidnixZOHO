import { render, screen, waitFor } from '@testing-library/react';
import VerifyEmailPage from './page';

const mockSearchParams = new URLSearchParams();
const mockPost = jest.fn();

jest.mock('next/navigation', () => ({
  useSearchParams: () => mockSearchParams,
}));

jest.mock('@/lib/api', () => ({
  post: (...args: unknown[]) => mockPost(...args),
}));

function setToken(token: string | null) {
  mockSearchParams.delete('token');
  if (token !== null) {
    mockSearchParams.set('token', token);
  }
}

describe('VerifyEmailPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setToken(null);
  });

  it('shows an error when the link has no token and skips the request', async () => {
    render(<VerifyEmailPage />);

    expect(
      await screen.findByText('The verification link is missing a token.'),
    ).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Email Verification' })).toBeInTheDocument();
  });

  it('posts the token and renders the server message on success', async () => {
    setToken('token-123');
    mockPost.mockResolvedValue({ message: 'Email verified, you can sign in.' });

    render(<VerifyEmailPage />);

    expect(screen.getByText('Verifying your email...')).toBeInTheDocument();
    expect(await screen.findByText('Email verified, you can sign in.')).toBeInTheDocument();
    expect(mockPost).toHaveBeenCalledWith('/auth/verify-email', { token: 'token-123' });
  });

  it('renders the error message when the request rejects', async () => {
    setToken('bad-token');
    mockPost.mockRejectedValue(new Error('This verification link has expired.'));

    render(<VerifyEmailPage />);

    expect(await screen.findByText('This verification link has expired.')).toBeInTheDocument();
  });

  it('falls back to a generic error when the rejection carries no message', async () => {
    setToken('bad-token');
    mockPost.mockRejectedValue(new Error(''));

    render(<VerifyEmailPage />);

    expect(await screen.findByText('Unable to verify this email link.')).toBeInTheDocument();
  });

  it('colors the status box by outcome', async () => {
    setToken('token-123');
    mockPost.mockResolvedValue({ message: 'Verified.' });

    render(<VerifyEmailPage />);

    const box = await screen.findByText('Verified.');
    expect(box.className).toContain('emerald');

    mockPost.mockRejectedValue(new Error('Nope'));
    setToken('other-token');
    render(<VerifyEmailPage />);

    const errorBox = await screen.findByText('Nope');
    await waitFor(() => expect(errorBox.className).toContain('red'));
  });

  it('links back to the login page', () => {
    render(<VerifyEmailPage />);

    expect(screen.getByRole('link', { name: 'Return to login' })).toHaveAttribute('href', '/login');
  });
});
