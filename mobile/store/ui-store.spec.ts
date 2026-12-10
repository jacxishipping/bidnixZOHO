import { useUiStore } from './ui-store';

const initial = useUiStore.getState();

beforeEach(() => {
  useUiStore.setState(initial, true);
});

describe('useUiStore', () => {
  it('starts without a live sync notice', () => {
    expect(useUiStore.getState().liveSyncNotice).toBeNull();
  });

  it('sets and clears the live sync notice', () => {
    useUiStore.getState().setLiveSyncNotice({ accountId: 'acc-1', at: 123 });

    expect(useUiStore.getState().liveSyncNotice).toEqual({ accountId: 'acc-1', at: 123 });

    useUiStore.getState().clearLiveSyncNotice();

    expect(useUiStore.getState().liveSyncNotice).toBeNull();
  });
});
