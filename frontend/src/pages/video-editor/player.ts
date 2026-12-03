import { button, div, input, span } from '../../components/ui/dom';

export type TimelineTrackKind = 'video' | 'audio' | 'caption';

export type TimelineTrackClip = {
  id: string | number;
  label: string;
  start: number;
  end: number;
  muted?: boolean;
  selected?: boolean;
};

export type TimelineTrackRow = {
  id: string;
  kind: TimelineTrackKind;
  label: string;
  muted?: boolean;
  clips: TimelineTrackClip[];
};

export type TimelineWidgetsOptions = {
  onScrubFromClientX: (clientX: number) => void;
  onScrubEnd?: () => void;
  onSelectClip?: (trackId: string, clipId: string | number) => void;
  onToggleTrackMute?: (trackId: string) => void;
  duration?: number;
  rulerTicks?: number;
};

export type PlaybackControlsOptions = {
  onTogglePlay: () => void;
  onStepFrames: (delta: number) => void;
  onSeek: (value: number) => void;
  onVolumeChange: (value: number) => void;
  getVolume: () => number;
};

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const totalSeconds = Math.floor(seconds);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildTimelineRulerTicks(
  duration = 60,
  tickCount = 5,
): HTMLDivElement[] {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 60;
  const steps = Math.max(2, tickCount);
  const ticks: HTMLDivElement[] = [];

  for (let i = 0; i < steps; i += 1) {
    const ratio = i / (steps - 1);
    const label = formatTimecode(safeDuration * ratio);
    ticks.push(
      div(
        {
          className: 'timeline-ruler-tick',
          style: `left:${(ratio * 100).toFixed(2)}%`,
        },
        label,
      ),
    );
  }

  return ticks;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export function createTimelineWidgets({
  onScrubFromClientX,
  onScrubEnd,
  onSelectClip,
  onToggleTrackMute,
  duration = 60,
  rulerTicks = 5,
}: TimelineWidgetsOptions) {
  let currentDuration = Number.isFinite(duration) && duration > 0 ? duration : 60;

  const playheadLine = div({
    className: 'timeline-playhead',
    style: 'left:0%',
    'aria-label': 'Playhead position',
  });

  const trimStartMarker = div({
    className: 'timeline-trim-marker trim-start no-timeline-scrub',
    style: 'left:0%',
    'aria-label': 'Trim start marker',
  });

  const trimEndMarker = div({
    className: 'timeline-trim-marker trim-end no-timeline-scrub',
    style: 'left:100%',
    'aria-label': 'Trim end marker',
  });

  const trimActiveZone = div({
    className: 'timeline-trim-active-zone',
    style: 'left:0%;right:0%;',
  });

  const thumbnailStrip = div({
    className: 'timeline-thumbnail-strip',
  });

  const videoTrackSegment = div(
    {
      className: 'video-track-segment',
    },
    thumbnailStrip,
    trimActiveZone,
    trimStartMarker,
    trimEndMarker,
    div(
      {
        className: 'video-track-title',
      },
      'Video Track • Main Source Clip',
    ),
  );

  const audioTrackSegment = div(
    {
      className: 'audio-track-segment',
    },
    div(
      { className: 'audio-track-title' },
      'Audio Track • Source Audio',
    ),
  );

  const multiTrackContainer = div({
    className: 'timeline-multitrack-lanes',
  });

  const timelineRuler = div(
    {
      className: 'timeline-ruler',
    },
    ...buildTimelineRulerTicks(currentDuration, rulerTicks),
  );

  let isScrubbing = false;

  const stopScrubbing = () => {
    if (!isScrubbing) return;
    isScrubbing = false;
    timelineTrackArea.classList.remove('is-scrubbing');
    window.removeEventListener('pointermove', handleWindowPointerMove);
    window.removeEventListener('pointerup', handleWindowPointerUp);
    window.removeEventListener('pointercancel', handleWindowPointerUp);
    onScrubEnd?.();
  };

  function handleWindowPointerMove(event: PointerEvent) {
    if (!isScrubbing) return;
    onScrubFromClientX(event.clientX);
  }

  function handleWindowPointerUp() {
    stopScrubbing();
  }

  const timelineTrackArea = div({
    className: 'timeline-track-area',
    onpointerdown: (event: PointerEvent) => {
      if (event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('.no-timeline-scrub')) return;

      isScrubbing = true;
      timelineTrackArea.classList.add('is-scrubbing');
      onScrubFromClientX(event.clientX);

      window.addEventListener('pointermove', handleWindowPointerMove);
      window.addEventListener('pointerup', handleWindowPointerUp);
      window.addEventListener('pointercancel', handleWindowPointerUp);
    },
  });

  timelineTrackArea.append(
    playheadLine,
    videoTrackSegment,
    audioTrackSegment,
    multiTrackContainer,
  );

  const setRulerDuration = (nextDuration: number) => {
    if (Number.isFinite(nextDuration) && nextDuration > 0) {
      currentDuration = nextDuration;
    }
    timelineRuler.replaceChildren(...buildTimelineRulerTicks(currentDuration, rulerTicks));
  };

  const setTracks = (tracks: TimelineTrackRow[]) => {
    const hasCustomTracks = tracks.length > 0;
    videoTrackSegment.classList.toggle('is-hidden', hasCustomTracks);
    audioTrackSegment.classList.toggle('is-hidden', hasCustomTracks);

    if (!hasCustomTracks) {
      multiTrackContainer.replaceChildren();
      return;
    }

    const laneElements = tracks.map((track) => {
      const muteBtn = onToggleTrackMute
        ? button(
            {
              type: 'button',
              className: `timeline-track-mute-btn no-timeline-scrub ${track.muted ? 'is-muted' : ''}`,
              'aria-pressed': String(Boolean(track.muted)),
              'aria-label': `${track.muted ? 'Unmute' : 'Mute'} ${track.label}`,
              onclick: (event: MouseEvent) => {
                event.stopPropagation();
                onToggleTrackMute(track.id);
              },
            },
            track.muted ? 'Muted' : 'Active',
          )
        : null;

      const header = div(
        { className: 'timeline-track-header no-timeline-scrub' },
        span({ className: 'timeline-track-name' }, track.label),
        muteBtn,
      );

      const clipNodes = track.clips.map((clip) => {
        const startPct = clampPercent((clip.start / currentDuration) * 100);
        const endPct = clampPercent((clip.end / currentDuration) * 100);
        const widthPct = Math.max(1, endPct - startPct);

        return div(
          {
            className: [
              'timeline-clip-item',
              `is-${track.kind}`,
              clip.selected ? 'is-selected' : '',
              clip.muted || track.muted ? 'is-muted' : '',
            ]
              .filter(Boolean)
              .join(' '),
            style: `left:${startPct.toFixed(2)}%;width:${widthPct.toFixed(2)}%`,
            title: `${clip.label} (${formatTimecode(clip.start)} - ${formatTimecode(clip.end)})`,
            onpointerdown: (event: PointerEvent) => {
              event.stopPropagation();
              onSelectClip?.(track.id, clip.id);
            },
          },
          span({ className: 'timeline-clip-label' }, clip.label),
        );
      });

      const clipsLane = div(
        { className: 'timeline-track-clips' },
        ...clipNodes,
      );

      return div(
        {
          className: `timeline-track-row track-kind-${track.kind} ${track.muted ? 'is-track-muted' : ''}`,
          'data-track-id': track.id,
        },
        header,
        clipsLane,
      );
    });

    multiTrackContainer.replaceChildren(...laneElements);
  };

  return {
    playheadLine,
    trimStartMarker,
    trimEndMarker,
    trimActiveZone,
    thumbnailStrip,
    videoTrackSegment,
    audioTrackSegment,
    multiTrackContainer,
    timelineRuler,
    timelineTrackArea,
    setRulerDuration,
    setTracks,
    destroy: stopScrubbing,
  };
}

export function createPlaybackControls({
  onTogglePlay,
  onStepFrames,
  onSeek,
  onVolumeChange,
  getVolume,
}: PlaybackControlsOptions) {
  const initialVolume = Math.min(1, Math.max(0, getVolume()));
  let lastNonZeroVolume = initialVolume > 0 ? initialVolume : 1;

  const timeDisplay = div(
    {
      className: 'playback-time-display',
      'aria-live': 'off',
    },
    '00:00 / 00:00',
  );

  const playPauseBtn = button(
    {
      type: 'button',
      className: 'playback-play-btn',
      title: 'Play',
      'aria-label': 'Play',
      'aria-pressed': 'false',
      onclick: onTogglePlay,
    },
    '▶',
  );

  const stepBackwardBtn = button(
    {
      type: 'button',
      className: 'playback-step-btn',
      title: 'Step backward one frame',
      'aria-label': 'Step backward one frame',
      onclick: () => onStepFrames(-1),
    },
    '⏮',
  );

  const stepForwardBtn = button(
    {
      type: 'button',
      className: 'playback-step-btn',
      title: 'Step forward one frame',
      'aria-label': 'Step forward one frame',
      onclick: () => onStepFrames(1),
    },
    '⏭',
  );

  const seekSlider = input({
    type: 'range',
    min: '0',
    max: '100',
    value: '0',
    step: '0.1',
    className: 'playback-seek-slider',
    'aria-label': 'Seek timeline position',
    oninput: (event: Event) => {
      const target = event.target as HTMLInputElement;
      onSeek(Number(target.value));
    },
  }) as HTMLInputElement;

  const volumeSlider = input({
    type: 'range',
    min: '0',
    max: '1',
    step: '0.05',
    value: String(initialVolume),
    className: 'playback-volume-slider',
    'aria-label': 'Playback volume',
    oninput: (event: Event) => {
      const value = Number((event.target as HTMLInputElement).value);
      if (value > 0) {
        lastNonZeroVolume = value;
      }
      syncMuteAppearance(value);
      onVolumeChange(value);
    },
  }) as HTMLInputElement;

  const speakerIcon = span(
    {
      className: 'playback-speaker-glyph',
      'aria-hidden': 'true',
    },
    initialVolume === 0 ? '🔇' : '🔊',
  );

  function syncMuteAppearance(volume: number) {
    const isMuted = volume <= 0;
    speakerIcon.textContent = isMuted ? '🔇' : '🔊';
    muteBtn.setAttribute('aria-pressed', String(isMuted));
    muteBtn.setAttribute('aria-label', isMuted ? 'Unmute' : 'Mute');
    muteBtn.setAttribute('title', isMuted ? 'Unmute' : 'Mute');
  }

  const muteBtn = button(
    {
      type: 'button',
      className: 'playback-mute-btn',
      title: initialVolume === 0 ? 'Unmute' : 'Mute',
      'aria-label': initialVolume === 0 ? 'Unmute' : 'Mute',
      'aria-pressed': String(initialVolume === 0),
      onclick: () => {
        const current = Number(volumeSlider.value);
        const nextVolume = current > 0 ? 0 : lastNonZeroVolume;
        if (nextVolume > 0) {
          lastNonZeroVolume = nextVolume;
        }
        volumeSlider.value = String(nextVolume);
        syncMuteAppearance(nextVolume);
        onVolumeChange(nextVolume);
      },
    },
    speakerIcon,
  );

  const setPlaying = (isPlaying: boolean) => {
    playPauseBtn.textContent = isPlaying ? '❚❚' : '▶';
    playPauseBtn.setAttribute('aria-pressed', String(isPlaying));
    playPauseBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
    playPauseBtn.setAttribute('title', isPlaying ? 'Pause' : 'Play');
  };

  const setTime = (currentSeconds: number, totalSeconds: number) => {
    timeDisplay.textContent = `${formatTimecode(currentSeconds)} / ${formatTimecode(totalSeconds)}`;
  };

  const setSeekPercent = (percent: number) => {
    const clamped = Math.min(100, Math.max(0, percent));
    seekSlider.value = String(clamped);
  };

  const setVolume = (volume: number) => {
    const clamped = Math.min(1, Math.max(0, volume));
    if (clamped > 0) {
      lastNonZeroVolume = clamped;
    }
    volumeSlider.value = String(clamped);
    syncMuteAppearance(clamped);
  };

  const playerHud = div(
    {
      className: 'player-hud',
    },
    div(
      {
        className: 'playback-controls-group',
      },
      stepBackwardBtn,
      playPauseBtn,
      stepForwardBtn,
      timeDisplay,
    ),
    seekSlider,
    div(
      {
        className: 'playback-volume-group',
      },
      muteBtn,
      volumeSlider,
    ),
  );

  return {
    timeDisplay,
    playPauseBtn,
    stepBackwardBtn,
    stepForwardBtn,
    seekSlider,
    volumeSlider,
    playerHud,
    setPlaying,
    setTime,
    setSeekPercent,
    setVolume,
  };
}