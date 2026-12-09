import { randomDelay } from './copart-delay';

describe('randomDelay', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('resolves after the minimum delay when Math.random is 0', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    let resolved = false;
    const promise = randomDelay(10, 20).then(() => {
      resolved = true;
    });

    jest.advanceTimersByTime(9);
    await Promise.resolve();
    expect(resolved).toBe(false);

    jest.advanceTimersByTime(1);
    await promise;
    expect(resolved).toBe(true);
  });

  it('resolves after the maximum delay when Math.random is near 1', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.999_999);
    const promise = randomDelay(10, 20);

    jest.advanceTimersByTime(19);
    expect(jest.getTimerCount()).toBe(1);

    jest.advanceTimersByTime(1);
    await expect(promise).resolves.toBeUndefined();
  });
});
