'use client';

import { useEffect, useRef } from 'react';

export type KeyboardShortcut = {
  key: string;
  description: string;
  handler: () => void;
};

const SEQUENCE_TIMEOUT_MS = 1000;

export function useKeyboardShortcuts(shortcuts: KeyboardShortcut[]) {
  const shortcutsRef = useRef(shortcuts);
  shortcutsRef.current = shortcuts;

  useEffect(() => {
    let sequence = '';
    let sequenceTimer: ReturnType<typeof setTimeout> | null = null;

    const handleKeydown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const isInputFocused =
        target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

      // Allow '?' even in inputs only when explicitly handled
      const isQuestionMark = event.key === '?';

      if (isInputFocused && !isQuestionMark) {
        return;
      }

      // Build sequence (e.g. 'g d')
      if (sequenceTimer) clearTimeout(sequenceTimer);

      const key = event.key === ' ' ? 'Space' : event.key;
      sequence = sequence ? `${sequence} ${key}` : key;

      // Check for matching shortcut
      const match = shortcutsRef.current.find((s) => s.key === sequence);
      if (match) {
        event.preventDefault();
        match.handler();
        sequence = '';
        return;
      }

      // Check if any shortcut starts with current sequence
      const hasPrefix = shortcutsRef.current.some((s) => s.key.startsWith(sequence));
      if (!hasPrefix) {
        sequence = '';
      }

      // Reset after 1s of inactivity
      sequenceTimer = setTimeout(() => {
        sequence = '';
      }, SEQUENCE_TIMEOUT_MS);
    };

    window.addEventListener('keydown', handleKeydown);
    return () => {
      window.removeEventListener('keydown', handleKeydown);
      if (sequenceTimer) clearTimeout(sequenceTimer);
    };
  }, []);
}
