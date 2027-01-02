import {
  stepVideoFrame,
  syncPlaybackButton,
  togglePlayback,
} from './transport';

export interface VideoPlaybackControllerDependencies {
  videoElement: HTMLVideoElement;
  getPlayPauseButton: () => HTMLButtonElement;
  getDuration: () => number;
  getTrimStart: () => number;
  getTrimEnd: () => number;
}

export function createVideoPlaybackController({
  videoElement,
  getPlayPauseButton,
  getDuration,
  getTrimStart,
  getTrimEnd,
}: VideoPlaybackControllerDependencies) {
  function syncPlaybackUI() {
    const isActive = Boolean(videoElement.src)
      && !videoElement.paused
      && !videoElement.ended;
    syncPlaybackButton(getPlayPauseButton(), videoElement, isActive);
  }

  function togglePlay() {
    togglePlayback(videoElement, syncPlaybackUI, getTrimStart(), getTrimEnd());
  }

  function stepFrames(delta: number) {
    stepVideoFrame(videoElement, getDuration(), delta);
    syncPlaybackUI();
  }

  function seekToPercent(value: number) {
    const duration = getDuration();
    if (!duration) return;
    videoElement.currentTime = (value / 100) * duration;
  }

  return { syncPlaybackUI, togglePlay, stepFrames, seekToPercent };
}
