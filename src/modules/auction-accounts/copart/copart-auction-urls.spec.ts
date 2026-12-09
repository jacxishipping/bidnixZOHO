import { resolveCopartAuctionDashboardFallbackUrl } from './copart-auction-urls';

describe('resolveCopartAuctionDashboardFallbackUrl', () => {
  it('returns null for non g2 auction URLs', () => {
    expect(
      resolveCopartAuctionDashboardFallbackUrl('https://www.copart.com/lot/123456'),
    ).toBeNull();
  });

  it('builds the auction URL from explicit yard and lane', () => {
    const resolved = resolveCopartAuctionDashboardFallbackUrl(
      'https://g2auction.copart.com/g2/auctions.html?auctionId=881&lane=A',
      '123',
      'B',
    );

    expect(resolved).toContain('auctionId=123');
    expect(resolved).toContain('lane=B');
  });

  it('falls back to query parameters and auctionDetails', () => {
    expect(
      resolveCopartAuctionDashboardFallbackUrl(
        'https://g2auction.copart.com/g2/auctions.html?auctionId=881&lane=A',
      ),
    ).toContain('auctionId=881');

    expect(
      resolveCopartAuctionDashboardFallbackUrl(
        'https://g2auction.copart.com/g2/auctions.html?auctionDetails=42-C',
      ),
    ).toMatch(/auctionId=42.*lane=C/);
  });

  it('parses the buyer login token when other sources are missing', () => {
    expect(
      resolveCopartAuctionDashboardFallbackUrl(
        'https://g2auction.copart.com/g2/api/v1/buyer/login/COPART881A?siteCode=',
      ),
    ).toMatch(/auctionId=881.*lane=A/);
  });

  it('returns null when the yard or lane cannot be resolved', () => {
    expect(
      resolveCopartAuctionDashboardFallbackUrl('https://g2auction.copart.com/g2/auctions.html'),
    ).toBeNull();
  });
});
