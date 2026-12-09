import { redirect } from 'next/navigation';
import LegacyLiveAuctionPage from './page';

jest.mock('next/navigation', () => ({
  redirect: jest.fn(),
}));

describe('LegacyLiveAuctionPage', () => {
  it('redirects the legacy live auction route to live bidding', () => {
    LegacyLiveAuctionPage();

    expect(redirect).toHaveBeenCalledWith('/live-bidding');
  });
});
