import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AudioTrack } from './types';
import { createAudioTrackPlayback } from './audio-tracks';

function createAudioElement() {
  const listeners = new Map<string, EventListener>();
  const audio = {
    currentTime: 0,
    paused: true,
    volume: 1,
    playbackRate: 1,
    preload: '',
    src: '',
    play: vi.fn(() => {
      audio.paused = false;
      return Promise.resolve();
    }),
    pause: vi.fn(() => {
      audio.paused = true;
    }),
    removeAttribute: vi.fn(),
    addEventListener: vi.fn((name: string, listener: EventListener) => listeners.set(name, listener)),
    removeEventListener: vi.fn((name: string) => listeners.delete(name)),
  } as unknown as HTMLAudioElement;
  return audio;
}

describe('audio layer playback', () => {
  afterEach(() => vi.restoreAllMocks());

  it('synchronizes imported audio with playhead, trim, and master level', () => {
    const audio = createAudioElement();
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) =>
      tagName === 'audio' ? audio : document.createElementNS('http://www.w3.org/1999/xhtml', tagName)) as typeof document.createElement);

    const eventListeners = new Map<string, EventListener>();
    const video = {
      currentTime: 5,
      paused: false,
      ended: false,
      playbackRate: 1.5,
      addEventListener: vi.fn((name: string, listener: EventListener) => eventListeners.set(name, listener)),
      removeEventListener: vi.fn((name: string) => eventListeners.delete(name)),
    } as unknown as HTMLVideoElement;
    let tracks: AudioTrack[] = [{
      id: 1,
      label: 'Music',
      fileName: 'music.mp3',
      dataUrl: 'data:audio/mp3;base64,AA==',
      volume: 0.5,
      trimStart: 2,
      trimEnd: 8,
      enabled: true,
    }];
    const playback = createAudioTrackPlayback({
      video,
      getTracks: () => tracks,
      getMasterVolume: () => 0.8,
    });

    playback.sync();

    expect(audio.currentTime).toBe(3);
    expect(audio.volume).toBe(0.4);
    expect(audio.playbackRate).toBe(1.5);
    expect(audio.play).toHaveBeenCalledOnce();

    tracks = tracks.map((track) => ({ ...track, enabled: false }));
    playback.sync();
    expect(audio.pause).toHaveBeenCalled();

    playback.destroy();
  });
});
