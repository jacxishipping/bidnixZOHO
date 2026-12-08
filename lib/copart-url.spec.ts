import {
  buildCopartAuctionDashboardUrl,
  buildCopartG2Url,
  buildCopartLiveAuctionUrl,
  buildCopartLotUrl,
  normalizeCopartTargetUrl,
} from './copart-url';

describe('copart-url', () => {
  describe('buildCopartLotUrl', () => {
    it('keeps only the digits of the lot number', () => {
      expect(buildCopartLotUrl('12345678')).toBe('https://www.copart.com/lot/12345678');
      expect(buildCopartLotUrl('lot-1234 56')).toBe('https://www.copart.com/lot/123456');
    });
  });

  describe('buildCopartAuctionDashboardUrl', () => {
    it('collapses whitespace into the auctionDetails query', () => {
      const url = new URL(buildCopartAuctionDashboardUrl(' 123 ', 'A  1'));

      expect(url.origin).toBe('https://www.copart.com');
      expect(url.pathname).toBe('/auctionDashboard');
      expect(url.searchParams.get('auctionDetails')).toBe('123-A 1');
    });
  });

  describe('buildCopartG2Url', () => {
    it('always sets the g2 app parameters', () => {
      const url = new URL(buildCopartG2Url());

      expect(url.origin).toBe('https://g2auction.copart.com');
      expect(url.pathname).toBe('/g2/auctions.html');
      expect(url.searchParams.get('siteLanguage')).toBe('en');
      expect(url.searchParams.get('appId')).toBe('g2');
      expect(url.searchParams.has('auctionId')).toBe(false);
      expect(url.searchParams.has('lane')).toBe(false);
    });

    it('prefers explicit yard and lane over auctionDetails', () => {
      const url = new URL(buildCopartG2Url('999', 'B', '123-A'));

      expect(url.searchParams.get('auctionId')).toBe('999');
      expect(url.searchParams.get('lane')).toBe('B');
    });

    it('falls back to auctionDetails when yard or lane is missing', () => {
      const url = new URL(buildCopartG2Url(null, null, ' 123 - A '));

      expect(url.searchParams.get('auctionId')).toBe('123');
      expect(url.searchParams.get('lane')).toBe('A');
    });
  });

  describe('buildCopartLiveAuctionUrl', () => {
    it('is the g2 auction URL', () => {
      expect(buildCopartLiveAuctionUrl('123', 'A')).toBe(buildCopartG2Url('123', 'A'));
    });
  });

  describe('normalizeCopartTargetUrl', () => {
    it('defaults to the auction dashboard', () => {
      expect(normalizeCopartTargetUrl()).toBe('https://www.copart.com/auctionDashboard');
    });

    it('turns a bare lot number into a lot URL', () => {
      expect(normalizeCopartTargetUrl('12345678')).toBe('https://www.copart.com/lot/12345678');
    });

    it('prefers the live auction when configured and given a bare lot number', () => {
      const normalized = new URL(
        normalizeCopartTargetUrl('12345678', null, {
          preferG2Auction: true,
          yardNumber: '123',
          laneName: 'A',
        }),
      );

      expect(normalized.origin).toBe('https://g2auction.copart.com');
      expect(normalized.searchParams.get('auctionId')).toBe('123');
      expect(normalized.searchParams.get('lane')).toBe('A');
    });

    it('resolves a relative lot path against the Copart origin', () => {
      expect(normalizeCopartTargetUrl('/lot/1234')).toBe('https://www.copart.com/lot/1234');
    });

    it('converts auctionDetails-only targets to the g2 URL when preferred', () => {
      const normalized = new URL(
        normalizeCopartTargetUrl('auctionDetails=123-A', null, { preferG2Auction: true }),
      );

      expect(normalized.searchParams.get('auctionId')).toBe('123');
      expect(normalized.searchParams.get('lane')).toBe('A');
    });

    it('converts a leading-slash auction path to the g2 URL using explicit yard and lane', () => {
      const normalized = new URL(
        normalizeCopartTargetUrl('/auctionDashboard', null, {
          preferG2Auction: true,
          yardNumber: '777',
          laneName: 'D',
        }),
      );

      expect(normalized.searchParams.get('auctionId')).toBe('777');
      expect(normalized.searchParams.get('lane')).toBe('D');
    });

    it('keeps the dashboard path when the g2 auction is not preferred', () => {
      expect(normalizeCopartTargetUrl('/auctionWidget?auctionDetails=123-A')).toBe(
        'https://www.copart.com/auctionWidget?auctionDetails=123-A',
      );
    });

    it('keeps a non-Copart host from taking over the target', () => {
      expect(normalizeCopartTargetUrl('https://example.com/lot/1')).toBe(
        'https://www.copart.com/auctionDashboard',
      );
      expect(normalizeCopartTargetUrl('https://example.com/lot/1', '987654')).toBe(
        'https://www.copart.com/lot/987654',
      );
    });

    it('upgrades a Copart target to https', () => {
      expect(normalizeCopartTargetUrl('http://www.copart.com/lot/1234')).toBe(
        'https://www.copart.com/lot/1234',
      );
    });

    it('maps a Copart g2 target back to g2 parameters when preferred', () => {
      const normalized = new URL(
        normalizeCopartTargetUrl(
          'https://g2auction.copart.com/g2/auctions.html?auctionId=555&lane=C',
          null,
          { preferG2Auction: true },
        ),
      );

      expect(normalized.searchParams.get('auctionId')).toBe('555');
      expect(normalized.searchParams.get('lane')).toBe('C');
    });
  });
});
