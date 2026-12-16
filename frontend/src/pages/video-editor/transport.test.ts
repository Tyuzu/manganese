import { describe, expect, it, vi } from 'vitest';
import { togglePlayback } from './transport';

function createVideo(overrides: Partial<HTMLVideoElement> = {}) {
  return {
    src: 'blob:video',
    paused: true,
    ended: false,
    currentTime: 0,
    duration: 10,
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
    ...overrides,
  } as unknown as HTMLVideoElement;
}

describe('video playback transport', () => {
  it('restarts from trim start after reaching the trim end', () => {
    const video = createVideo({ currentTime: 4 });
    const syncPlaybackUI = vi.fn();

    togglePlayback(video, syncPlaybackUI, 1, 4);

    expect(video.currentTime).toBe(1);
    expect(video.play).toHaveBeenCalledOnce();
    expect(syncPlaybackUI).toHaveBeenCalledOnce();
  });

  it('restarts from trim start after the media naturally ends', () => {
    const video = createVideo({ currentTime: 10, ended: true });

    togglePlayback(video, vi.fn(), 2, 10);

    expect(video.currentTime).toBe(2);
    expect(video.play).toHaveBeenCalledOnce();
  });

  it('resumes from the current position when paused mid-clip', () => {
    const video = createVideo({ currentTime: 2 });

    togglePlayback(video, vi.fn(), 1, 4);

    expect(video.currentTime).toBe(2);
    expect(video.play).toHaveBeenCalledOnce();
  });

  it('pauses an actively playing video without seeking', () => {
    const video = createVideo({ paused: false, currentTime: 2 });

    togglePlayback(video, vi.fn(), 1, 4);

    expect(video.pause).toHaveBeenCalledOnce();
    expect(video.currentTime).toBe(2);
  });
});