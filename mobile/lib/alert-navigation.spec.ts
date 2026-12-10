import { destinationLabelForAlert, navigateFromAlert } from './alert-navigation';

function makeRouter() {
  return { push: jest.fn() };
}

describe('destinationLabelForAlert', () => {
  it('labels lot and vehicle routes with an id as "Open lot"', () => {
    expect(destinationLabelForAlert('bid', { route: '/lot/[id]', id: '42' })).toBe('Open lot');
    expect(destinationLabelForAlert('bid', { route: '/vehicles/[id]', id: '42' })).toBe('Open lot');
  });

  it('does not treat a lot route without an id as a lot destination', () => {
    expect(destinationLabelForAlert('bid', { route: '/lot/[id]' })).toBe('Open bids');
    expect(destinationLabelForAlert('auction_won', { route: '/lot/[id]' })).toBe('Open post-sale');
  });

  it('maps invoice and bid routes', () => {
    expect(destinationLabelForAlert('anything', { route: '/invoices' })).toBe('Open invoices');
    expect(destinationLabelForAlert('anything', { route: '/bids' })).toBe('Open bids');
  });

  it('falls back to post-sale for won and lost alerts', () => {
    expect(destinationLabelForAlert('auction_won')).toBe('Open post-sale');
    expect(destinationLabelForAlert('auction_lost')).toBe('Open post-sale');
  });

  it('defaults to bids for unknown alerts and missing data', () => {
    expect(destinationLabelForAlert('bid_placed', null)).toBe('Open bids');
    expect(destinationLabelForAlert('bid_placed', undefined)).toBe('Open bids');
    expect(destinationLabelForAlert('bid_placed', {})).toBe('Open bids');
  });
});

describe('navigateFromAlert', () => {
  it('opens a lot with the alert source flag', () => {
    const router = makeRouter();

    navigateFromAlert(router, { data: { route: '/lot/[id]', id: '123' } });

    expect(router.push).toHaveBeenCalledWith('/lot/123?source=alert');
  });

  it('treats vehicle routes the same as lot routes', () => {
    const router = makeRouter();

    navigateFromAlert(router, { data: { route: '/vehicles/[id]', id: '999' } });

    expect(router.push).toHaveBeenCalledWith('/lot/999?source=alert');
  });

  it('ignores a lot route whose id is not a string', () => {
    const router = makeRouter();

    navigateFromAlert(router, { data: { route: '/lot/[id]', id: 7 as unknown as string } });

    expect(router.push).toHaveBeenCalledWith('/(tabs)/alerts');
  });

  it('opens the invoices and bids tabs', () => {
    const invoicesRouter = makeRouter();
    const bidsRouter = makeRouter();

    navigateFromAlert(invoicesRouter, { data: { route: '/invoices' } });
    navigateFromAlert(bidsRouter, { data: { route: '/bids' } });

    expect(invoicesRouter.push).toHaveBeenCalledWith('/(tabs)/invoices');
    expect(bidsRouter.push).toHaveBeenCalledWith('/(tabs)/bids');
  });

  it('sends won and lost alerts to invoices', () => {
    const wonRouter = makeRouter();
    const lostRouter = makeRouter();

    navigateFromAlert(wonRouter, { type: 'auction_won' });
    navigateFromAlert(lostRouter, { type: 'auction_lost' });

    expect(wonRouter.push).toHaveBeenCalledWith('/(tabs)/invoices');
    expect(lostRouter.push).toHaveBeenCalledWith('/(tabs)/invoices');
  });

  it('falls back to the alerts tab', () => {
    const router = makeRouter();

    navigateFromAlert(router, { type: 'bid_placed', data: null });

    expect(router.push).toHaveBeenCalledWith('/(tabs)/alerts');
  });

  it('prefers route data over the alert type', () => {
    const router = makeRouter();

    navigateFromAlert(router, { type: 'auction_won', data: { route: '/bids' } });

    expect(router.push).toHaveBeenCalledWith('/(tabs)/bids');
  });
});
