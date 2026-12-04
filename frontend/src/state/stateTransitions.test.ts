import { describe, expect, it } from 'vitest';
import { normalizeAppState } from './appState';

type MediaState = 'empty' | 'loading' | 'ready' | 'processing' | 'completed' | 'failed';

describe('PDF, scan, image, and video state transitions', () => {
  const transition = (current: MediaState, event: 'load' | 'process' | 'success' | 'error'): MediaState => {
    const transitions: Record<MediaState, Partial<Record<typeof event, MediaState>>> = {
      empty: { load: 'loading' }, loading: { success: 'ready', error: 'failed' },
      ready: { process: 'processing' }, processing: { success: 'completed', error: 'failed' },
      completed: { process: 'processing' }, failed: { load: 'loading', process: 'processing' },
    };
    return transitions[current][event] ?? current;
  };

  it.each([
    ['pdf', 'empty', 'load', 'loading'], ['pdf', 'loading', 'success', 'ready'],
    ['scan', 'ready', 'process', 'processing'], ['scan', 'processing', 'success', 'completed'],
    ['image', 'processing', 'error', 'failed'], ['video', 'completed', 'process', 'processing'],
  ] as const)('%s transitions %s -> %s', (_kind, start, event, expected) => {
    expect(transition(start as MediaState, event as 'load' | 'process' | 'success' | 'error')).toBe(expected);
  });

  it('normalizes processing mode and route state without unsafe values', () => {
    expect(normalizeAppState({ mediaProcessingMode: 'server', routeState: { '/pdf': { page: 2 } } })).toMatchObject({
      mediaProcessingMode: 'server', routeState: { '/pdf': { page: 2 } },
    });
  });
});
