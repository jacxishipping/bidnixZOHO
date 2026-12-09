/**
 * @jest-environment jsdom
 * @jest-environment-options {"url": "https://g2auction.copart.com/"}
 */
import { CopartPageTarget, extractSinglePageSnapshot } from './copart-page-extraction';

const target = (key: string, label = key): CopartPageTarget => ({
  key,
  label,
  url: `https://www.copart.com/${key}`,
});

const page = {
  evaluate: async <T>(fn: (arg: CopartPageTarget) => T, arg: CopartPageTarget) => fn(arg),
};

const setBodyText = (text: string) => {
  Object.defineProperty(document.body, 'innerText', {
    value: text,
    configurable: true,
  });
};

describe('extractSinglePageSnapshot on g2', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    delete (document.body as { innerText?: string }).innerText;
  });

  it('extracts Today’s Auctions rows with links, yard, lane and bid data', async () => {
    document.body.innerHTML = `
      <div class="list-view__row" data-auction-id="123">
        <span class="event__name">Dallas TX</span>
        <a href="https://g2auction.copart.com/g2/auctions.html?auctionId=123&lane=A">Join</a>
        <a href="https://g2auction.copart.com/saleListResult?auctionId=123">View list</a>
        <img src="/images/lot-1.jpg" />
        <p>Lot # 74029845 · 5 items · 10:30 AM · Current Bid: $1,200 · Live Right Now</p>
      </div>
    `;

    const snapshot = await extractSinglePageSnapshot(
      page,
      target('todays-auctions', "Today's Auctions"),
    );

    expect(snapshot.key).toBe('todays-auctions');
    expect(snapshot.url).toBe('https://g2auction.copart.com/');
    expect(snapshot.headers).toContain('Yard number');
    expect(snapshot.rowCount).toBe(1);

    const row = snapshot.rows[0];
    expect(row.values['Lot #']).toBe('74029845');
    expect(row.values['Yard number']).toBe('123');
    expect(row.values.Lane).toBe('A');
    expect(row.values['Sale name']).toBe('Dallas TX');
    expect(row.values['Sale Time']).toBe('10:30 AM');
    expect(row.values['Current Bid']).toBe('$1,200');
    expect(row.values['Item Numbers']).toBe('5');
    expect(row.values.Conditions).toBe('Live Right Now');
    expect(row.primaryUrl).toBe(
      'https://g2auction.copart.com/g2/auctions.html?auctionId=123&lane=A',
    );
    expect(row.viewListUrl).toBe('https://g2auction.copart.com/saleListResult?auctionId=123');
    expect(row.imageUrl).toBe('/images/lot-1.jpg');
  });

  it('reports an empty message when no auctions are listed', async () => {
    document.body.innerHTML = '<div>No live auctions</div>';
    setBodyText('no live auctions scheduled today');

    const snapshot = await extractSinglePageSnapshot(page, target('todays-auctions'));

    expect(snapshot.rows).toEqual([]);
    expect(snapshot.rowCount).toBe(0);
    expect(snapshot.emptyMessage).toBe('There are no auctions available at this time.');
  });
});
