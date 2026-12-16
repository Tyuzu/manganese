import type { AudioTrack } from './types';

type AudioTrackPlaybackDeps = {
  video: HTMLVideoElement;
  getTracks: () => AudioTrack[];
  getMasterVolume: () => number;
};

export function createAudioTrackPlayback({ video, getTracks, getMasterVolume }: AudioTrackPlaybackDeps) {
  const elements = new Map<number, HTMLAudioElement>();
  let isSyncing = false;

  const sync = () => {
    if (isSyncing) return;
    isSyncing = true;
    try {
      const tracks = getTracks();
      const activeIds = new Set(tracks.map((track) => track.id));
      for (const [id, element] of elements) {
        if (!activeIds.has(id)) {
          element.pause();
          element.removeAttribute('src');
          elements.delete(id);
        }
      }

      for (const track of tracks) {
        if (!track.dataUrl) continue;
        let element = elements.get(track.id);
        if (!element) {
          element = document.createElement('audio');
          element.preload = 'auto';
          element.src = track.dataUrl;
          element.addEventListener('loadedmetadata', sync);
          elements.set(track.id, element);
        }

        element.volume = Math.max(0, Math.min(1, getMasterVolume() * track.volume));
        element.playbackRate = video.playbackRate;
        const withinTrack = track.enabled && video.currentTime >= track.trimStart && video.currentTime < track.trimEnd;
        if (!withinTrack) {
          element.pause();
          continue;
        }

        const desiredTime = Math.max(0, video.currentTime - track.trimStart);
        if (Math.abs(element.currentTime - desiredTime) > 0.18) {
          try {
            element.currentTime = desiredTime;
          } catch {
            // Wait for the audio metadata before seeking.
          }
        }
        if (video.paused || video.ended) {
          element.pause();
        } else if (element.paused) {
          void element.play().catch(() => undefined);
        }
      }
    } finally {
      isSyncing = false;
    }
  };

  const eventNames = ['play', 'pause', 'ended', 'timeupdate', 'seeking', 'seeked', 'ratechange'];
  for (const eventName of eventNames) video.addEventListener(eventName, sync);

  return {
    sync,
    destroy: () => {
      for (const element of elements.values()) {
        element.pause();
        element.removeAttribute('src');
      }
      elements.clear();
      for (const eventName of eventNames) video.removeEventListener(eventName, sync);
    },
  };
}
