import LegacyRouteRedirectPage from './page';

const mockRedirect = jest.fn();
const mockNotFound = jest.fn();

jest.mock('next/navigation', () => ({
  redirect: (url: string) => {
    mockRedirect(url);
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  notFound: () => {
    mockNotFound();
    throw new Error('NEXT_NOT_FOUND');
  },
}));

// The page is an async server component: call it directly instead of rendering.
const callPage = (legacy?: string[]) =>
  LegacyRouteRedirectPage({ params: Promise.resolve({ legacy }) });

beforeEach(() => {
  mockRedirect.mockReset();
  mockNotFound.mockReset();
});

describe('LegacyRouteRedirectPage', () => {
  it.each([
    [['open-bids'], '/bids'],
    [['(tabs)', 'bids'], '/bids'],
    [['(tabs)', 'invoices'], '/invoices'],
  ])('redirects %j to %s', async (segments, expected) => {
    await expect(callPage(segments)).rejects.toThrow(`NEXT_REDIRECT:${expected}`);
    expect(mockRedirect).toHaveBeenCalledWith(expected);
    expect(mockNotFound).not.toHaveBeenCalled();
  });

  it('redirects a legacy lot path to the vehicle record', async () => {
    await expect(callPage(['lot', '1234'])).rejects.toThrow('NEXT_REDIRECT:/vehicles/1234');
    expect(mockRedirect).toHaveBeenCalledWith('/vehicles/1234');
  });

  it('encodes the lot number when redirecting', async () => {
    await expect(callPage(['lot', 'AB 12/34'])).rejects.toThrow(
      'NEXT_REDIRECT:/vehicles/AB%2012%2F34',
    );
  });

  it('notFound() when there are no segments', async () => {
    await expect(callPage()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mockNotFound).toHaveBeenCalled();
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it('notFound() for an unknown legacy path', async () => {
    await expect(callPage(['somewhere', 'else'])).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mockNotFound).toHaveBeenCalled();
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it('notFound() for a malformed lot path', async () => {
    await expect(callPage(['lot'])).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(callPage(['lot', '1', '2'])).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});
