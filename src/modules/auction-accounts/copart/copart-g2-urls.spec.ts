import {
  buildCopartG2AuctionUrl,
  isCopartG2AuctionUrl,
  isCopartG2BuyerLoginUrl,
  normalizeCopartG2BuyerLoginUrl,
  resolveCopartWebviewUpstreamReferer,
} from './copart-g2-urls';

describe('copart-g2-urls', () => {
  it('builds a g2 auction URL for a yard and lane', () => {
    const url = new URL(buildCopartG2AuctionUrl(' 123 ', ' A '));

    expect(url.origin).toBe('https://g2auction.copart.com');
    expect(url.pathname).toBe('/g2/auctions.html');
    expect(url.searchParams.get('auctionId')).toBe('123');
    expect(url.searchParams.get('lane')).toBe('A');
    expect(url.searchParams.get('appId')).toBe('g2');
    expect(url.searchParams.get('siteLanguage')).toBe('en');
  });

  it('recognizes g2 auction and buyer login URLs', () => {
    expect(isCopartG2AuctionUrl('https://g2auction.copart.com/g2/auctions.html?lane=A')).toBe(true);
    expect(
      isCopartG2AuctionUrl('https://g2auction.copart.com/g2/api/v1/buyer/login/COPART123A'),
    ).toBe(true);
    expect(isCopartG2AuctionUrl('https://www.copart.com/lot/1')).toBe(false);
    expect(isCopartG2AuctionUrl('not a url')).toBe(false);

    expect(isCopartG2BuyerLoginUrl('https://g2auction.copart.com/g2/api/v1/buyer/login/X')).toBe(
      true,
    );
    expect(isCopartG2BuyerLoginUrl('https://g2auction.copart.com/g2/auctions.html')).toBe(false);
  });

  it('normalizes a g2 buyer login token into COPART{yard}{lane} form', () => {
    const normalized = new URL(
      normalizeCopartG2BuyerLoginUrl(
        'https://g2auction.copart.com/g2/api/v1/buyer/login/copart123a?siteCode=',
      ),
    );

    expect(normalized.pathname).toBe('/g2/api/v1/buyer/login/COPART123A');
    expect(normalized.searchParams.get('language')).toBe('en');
  });

  it('leaves non-g2 and unparseable URLs untouched', () => {
    const dashboard = 'https://www.copart.com/dashboard';
    expect(normalizeCopartG2BuyerLoginUrl(dashboard)).toBe(new URL(dashboard).toString());
    expect(normalizeCopartG2BuyerLoginUrl('https://g2auction.copart.com/g2/auctions.html')).toBe(
      'https://g2auction.copart.com/g2/auctions.html',
    );
    expect(normalizeCopartG2BuyerLoginUrl('not a url')).toBe('not a url');
  });

  it('keeps the requested URL as referer only for auction widget targets', () => {
    expect(
      resolveCopartWebviewUpstreamReferer(
        'https://www.copart.com/requested',
        'https://www.copart.com/auctionWidget/1',
      ),
    ).toBe('https://www.copart.com/requested');

    expect(
      resolveCopartWebviewUpstreamReferer(
        'https://www.copart.com/requested',
        'https://www.copart.com/lot/1',
      ),
    ).toBe('https://www.copart.com/lot/1');
  });
});
