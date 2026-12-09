import { redirect } from 'next/navigation';
import OpenBidsLegacyPage from './page';

jest.mock('next/navigation', () => ({
  redirect: jest.fn(),
}));

describe('OpenBidsLegacyPage', () => {
  it('redirects the legacy open bids route to the bids page', () => {
    OpenBidsLegacyPage();

    expect(redirect).toHaveBeenCalledWith('/bids');
  });
});
