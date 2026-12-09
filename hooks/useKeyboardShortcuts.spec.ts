import { act, fireEvent, renderHook } from '@testing-library/react';
import { useKeyboardShortcuts, type KeyboardShortcut } from './useKeyboardShortcuts';

const setup = (initial: KeyboardShortcut[]) =>
  renderHook(({ shortcuts }) => useKeyboardShortcuts(shortcuts), {
    initialProps: { shortcuts: initial },
  });

describe('useKeyboardShortcuts', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('runs a handler on a matching key and prevents the default action', () => {
    const handler = jest.fn();
    setup([{ key: 'k', description: 'Move up', handler }]);

    const notPrevented = fireEvent.keyDown(document.body, { key: 'k' });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(notPrevented).toBe(false);
  });

  it('matches multi-key sequences', () => {
    const handler = jest.fn();
    setup([{ key: 'g d', description: 'Go to dashboard', handler }]);

    fireEvent.keyDown(document.body, { key: 'g' });
    expect(handler).not.toHaveBeenCalled();

    fireEvent.keyDown(document.body, { key: 'd' });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('resets a partial sequence after the timeout', () => {
    const handler = jest.fn();
    setup([{ key: 'g d', description: 'Go to dashboard', handler }]);

    fireEvent.keyDown(document.body, { key: 'g' });
    act(() => {
      jest.advanceTimersByTime(1001);
    });
    fireEvent.keyDown(document.body, { key: 'd' });

    expect(handler).not.toHaveBeenCalled();
  });

  it('drops a sequence that no longer matches a prefix', () => {
    const handler = jest.fn();
    setup([{ key: 'g d', description: 'Go to dashboard', handler }]);

    fireEvent.keyDown(document.body, { key: 'g' });
    fireEvent.keyDown(document.body, { key: 'x' });
    fireEvent.keyDown(document.body, { key: 'd' });

    expect(handler).not.toHaveBeenCalled();
  });

  it('ignores keys typed into inputs unless they are a question mark', () => {
    const handler = jest.fn();
    const helpHandler = jest.fn();
    setup([
      { key: 'k', description: 'Move up', handler },
      { key: '?', description: 'Show help', handler: helpHandler },
    ]);

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    fireEvent.keyDown(input, { key: 'k' });
    expect(handler).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: '?' });
    expect(helpHandler).toHaveBeenCalledTimes(1);

    input.remove();
  });

  it('normalizes the space key', () => {
    const handler = jest.fn();
    setup([{ key: 'Space', description: 'Play/pause', handler }]);

    fireEvent.keyDown(document.body, { key: ' ' });

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('uses the latest shortcuts after a rerender', () => {
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = setup([{ key: 'k', description: 'First', handler: first }]);

    rerender({ shortcuts: [{ key: 'k', description: 'Second', handler: second }] });
    fireEvent.keyDown(document.body, { key: 'k' });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('removes the listener on unmount', () => {
    const handler = jest.fn();
    const { unmount } = setup([{ key: 'k', description: 'Move up', handler }]);

    unmount();
    fireEvent.keyDown(document.body, { key: 'k' });

    expect(handler).not.toHaveBeenCalled();
  });
});
