/**
 * @jest-environment jsdom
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

describe('extractSinglePageSnapshot', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    delete (document.body as { innerText?: string }).innerText;
  });

  it('maps a generic results table using its headers and prefers auction links', async () => {
    document.body.innerHTML = `
      <table>
        <thead>
          <tr><th>Lot</th><th>Vehicle</th><th>Bid</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>74029845</td>
            <td>2020 Toyota Camry</td>
            <td>$1,200</td>
          </tr>
          <tr>
            <td><a href="https://www.copart.com/lot/74029846">74029846</a></td>
            <td>2019 Honda Accord</td>
            <td><a href="https://www.copart.com/auctionWidget/123">$900</a></td>
          </tr>
        </tbody>
      </table>
    `;

    const snapshot = await extractSinglePageSnapshot(page, target('my-bids', 'My Bids'));

    expect(snapshot.headers).toEqual(['Lot', 'Vehicle', 'Bid']);
    expect(snapshot.rows).toHaveLength(2);
    expect(snapshot.rows[0]).toMatchObject({
      values: { Lot: '74029845', Vehicle: '2020 Toyota Camry', Bid: '$1,200' },
      primaryUrl: null,
      imageUrl: null,
    });
    expect(snapshot.rows[1].primaryUrl).toBe('https://www.copart.com/auctionWidget/123');
    expect(snapshot.rowCount).toBe(2);
  });

  it('prefers the auction table with a Sale Time column on Today’s Auctions', async () => {
    document.body.innerHTML = `
      <table>
        <thead><tr><th>Lot</th><th>Vehicle</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>A</td></tr>
          <tr><td>2</td><td>B</td></tr>
          <tr><td>3</td><td>C</td></tr>
        </tbody>
      </table>
      <table>
        <thead><tr><th>Lot</th><th>Lane</th><th>Sale Time</th><th>Bid</th></tr></thead>
        <tbody><tr><td>74029845</td><td>A</td><td>10:30 AM</td><td>$1,200</td></tr></tbody>
      </table>
    `;

    const snapshot = await extractSinglePageSnapshot(page, target('todays-auctions'));

    expect(snapshot.headers).toEqual(['Lot', 'Lane', 'Sale Time', 'Bid']);
    expect(snapshot.rows).toHaveLength(1);
    expect(snapshot.rows[0].values.Lane).toBe('A');
  });

  it('falls back to lane cards when Today’s Auctions has no usable table', async () => {
    document.body.innerHTML = `
      <div data-uname="todaysAuctionLaneContent">
        <a href="https://www.copart.com/lot/74029845">lot</a>
        <span>Lot # 74029845 $1,500 Lane: B Live Right Now 10:30 AM Dallas, TX</span>
      </div>
    `;

    const snapshot = await extractSinglePageSnapshot(page, target('todays-auctions'));

    expect(snapshot.headers).toEqual([
      'Lot #',
      'Vehicle',
      'Conditions',
      'Lane',
      'Location',
      'Sale Time',
      'Current Bid',
    ]);
    expect(snapshot.rows).toHaveLength(1);
    expect(snapshot.rows[0].values).toMatchObject({
      'Lot #': '74029845',
      Conditions: 'Live Right Now',
      Lane: 'B',
      Location: 'Dallas, TX',
      'Sale Time': '10:30 AM',
      'Current Bid': '$1,500',
    });
    expect(snapshot.rows[0].primaryUrl).toBe('https://www.copart.com/lot/74029845');
  });

  it('uses the Showing X to Y of Z total for the row count', async () => {
    document.body.innerHTML = `
      <table>
        <thead><tr><th>Lot</th><th>Lane</th></tr></thead>
        <tbody><tr><td>74029845</td><td>A</td></tr></tbody>
      </table>
    `;
    setBodyText('Showing 1 to 10 of 250 entries');

    const snapshot = await extractSinglePageSnapshot(page, target('search-results'));

    expect(snapshot.rows).toHaveLength(1);
    expect(snapshot.rowCount).toBe(250);
  });

  it('returns an empty snapshot when the page has no data', async () => {
    document.body.innerHTML = '<div>nothing here</div>';

    const snapshot = await extractSinglePageSnapshot(page, target('lots-won'));

    expect(snapshot.headers).toEqual([]);
    expect(snapshot.rows).toEqual([]);
    expect(snapshot.rowCount).toBe(0);
    expect(snapshot.emptyMessage).toBeNull();
  });
});
