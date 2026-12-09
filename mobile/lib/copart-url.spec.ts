import {
  buildCopartAuctionDashboardUrl,
  buildCopartG2Url,
  buildCopartLiveAuctionUrl,
  buildCopartLotUrl,
  normalizeCopartTargetUrl,
} from './copart-url';

describe('Copart URL builders', () => {
  it('builds a lot URL from digits only', () => {
    expect(buildCopartLotUrl('12345678')).toBe('https://www.copart.com/lot/12345678');
    expect(buildCopartLotUrl('lot 123-456')).toBe('https://www.copart.com/lot/123456');
  });

  it('builds a dashboard URL with normalized auction details', () => {
    expect(buildCopartAuctionDashboardUrl('  23 ', ' CC ')).toBe(
      'https://www.copart.com/auctionDashboard?auctionDetails=23-CC',
    );
  });

  it('builds a G2 URL from explicit yard and lane', () => {
    const url = new URL(buildCopartG2Url('23', 'CC'));
    expect(url.origin).toBe('https://g2auction.copart.com');
    expect(url.pathname).toBe('/g2/auctions.html');
    expect(url.searchParams.get('siteLanguage')).toBe('en');
    expect(url.searchParams.get('appId')).toBe('g2');
    expect(url.searchParams.get('auctionId')).toBe('23');
    expect(url.searchParams.get('lane')).toBe('CC');
  });

  it('parses auctionDetails when yard and lane are not supplied', () => {
    const url = new URL(buildCopartG2Url(null, null, '45-Lane A'));
    expect(url.searchParams.get('auctionId')).toBe('45');
    expect(url.searchParams.get('lane')).toBe('Lane A');
  });

  it('omits empty G2 params', () => {
    const url = new URL(buildCopartG2Url('', ''));
    expect(url.searchParams.has('auctionId')).toBe(false);
    expect(url.searchParams.has('lane')).toBe(false);
  });

  it('aliases the live auction URL to G2', () => {
    expect(buildCopartLiveAuctionUrl('23', 'CC')).toBe(buildCopartG2Url('23', 'CC'));
  });
});

describe('normalizeCopartTargetUrl', () => {
  it('turns a bare lot number into a lot URL', () => {
    expect(normalizeCopartTargetUrl('12345678')).toBe('https://www.copart.com/lot/12345678');
  });

  it('prefers the G2 auction URL for a lot number when requested', () => {
    expect(
      normalizeCopartTargetUrl('12345678', null, {
        preferG2Auction: true,
        yardNumber: '23',
        laneName: 'CC',
      }),
    ).toBe(buildCopartG2Url('23', 'CC'));
  });

  it('resolves a relative lot path against Copart', () => {
    expect(normalizeCopartTargetUrl('/lot/987654')).toBe('https://www.copart.com/lot/987654');
  });

  it('keeps a Copart URL and forces https', () => {
    expect(normalizeCopartTargetUrl('http://www.copart.com/lot/5')).toBe(
      'https://www.copart.com/lot/5',
    );
  });

  it('routes a bare auctionDetails query to the dashboard', () => {
    expect(normalizeCopartTargetUrl('?auctionDetails=23-CC')).toBe(
      'https://www.copart.com/auctionDashboard?auctionDetails=23-CC',
    );
  });

  it('routes auctionDetails to G2 when requested', () => {
    expect(normalizeCopartTargetUrl('auctionDetails=23-CC', null, { preferG2Auction: true })).toBe(
      buildCopartG2Url(null, null, '23-CC'),
    );
  });

  it('converts a dashboard URL to G2 when requested', () => {
    expect(
      normalizeCopartTargetUrl(
        'https://www.copart.com/auctionDashboard?auctionDetails=23-CC',
        null,
        {
          preferG2Auction: true,
        },
      ),
    ).toBe(buildCopartG2Url(null, null, '23-CC'));
  });

  it('falls back for a non-Copart host', () => {
    expect(normalizeCopartTargetUrl('https://evil.example/lot/1', '777')).toBe(
      'https://www.copart.com/lot/777',
    );
    expect(normalizeCopartTargetUrl('https://evil.example/lot/1')).toBe(
      'https://www.copart.com/auctionDashboard',
    );
  });

  it('falls back for malformed input', () => {
    expect(normalizeCopartTargetUrl('http://[', '42')).toBe('https://www.copart.com/lot/42');
    expect(normalizeCopartTargetUrl(null, null)).toBe('https://www.copart.com/auctionDashboard');
  });
});
