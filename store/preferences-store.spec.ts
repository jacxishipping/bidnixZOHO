import { usePreferencesStore } from './preferences-store';

const defaults = {
  lastDealerFilter: '',
  lastDateRange: '',
  lastPageSize: 10,
  lastSearchQuery: '',
};

describe('usePreferencesStore', () => {
  beforeEach(() => {
    localStorage.clear();
    usePreferencesStore.setState(defaults);
  });

  it('starts with empty filters and a page size of 10', () => {
    const state = usePreferencesStore.getState();

    expect(state.lastDealerFilter).toBe('');
    expect(state.lastDateRange).toBe('');
    expect(state.lastPageSize).toBe(10);
    expect(state.lastSearchQuery).toBe('');
  });

  it('updates each preference independently', () => {
    const { setLastDealerFilter, setLastDateRange, setLastPageSize, setLastSearchQuery } =
      usePreferencesStore.getState();

    setLastDealerFilter('dealer-1');
    setLastDateRange('30d');
    setLastPageSize(25);
    setLastSearchQuery('toyota');

    const state = usePreferencesStore.getState();
    expect(state.lastDealerFilter).toBe('dealer-1');
    expect(state.lastDateRange).toBe('30d');
    expect(state.lastPageSize).toBe(25);
    expect(state.lastSearchQuery).toBe('toyota');
  });

  it('persists preferences under the jx-preferences key', () => {
    usePreferencesStore.getState().setLastPageSize(50);

    const stored = JSON.parse(localStorage.getItem('jx-preferences') ?? '{}');

    expect(stored.state.lastPageSize).toBe(50);
  });
});
