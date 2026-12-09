import { redirect } from 'next/navigation';
import LegacyLiveAuctionsPage from './page';

jest.mock('next/navigation', () => ({
  redirect: jest.fn(),
}));

describe('LegacyLiveAuctionsPage', () => {
  it('redirects the legacy live auctions route to live bidding', () => {
    LegacyLiveAuctionsPage();

    expect(redirect).toHaveBeenCalledWith('/live-bidding');
  });
});
