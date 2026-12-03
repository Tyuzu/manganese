import type { ClipTransition, TimelineClipSegment } from './types';
import { clampValue } from './utils';
import { div, p, span } from '../../components/ui/dom';

export type TimelineState = {
  trimStart: number;
  trimEnd: number;
  duration: number;
  playbackRate: number;
  activeTransition: ClipTransition;
  currentTime: number;
  clipSegments: TimelineClipSegment[];
  videoElement: HTMLVideoElement;
};

export type TimelineRendererDeps = {
  state: TimelineState;
  toolContainer: HTMLElement;
  createSliderControl: (
    title: string,
    value: number,
    min: number,
    max: number,
    onChange: (value: number) => void,
    step?: number,
  ) => HTMLElement;
  createSelectDropdown: (
    options: string[],
    selected: string,
    onChange: (value: string) => void,
  ) => HTMLSelectElement;
  createPresetButton: (
    name: string,
    onClick: () => void,
  ) => HTMLButtonElement;
  setTrimStart: (value: number) => void;
  setTrimEnd: (value: number) => void;
  setActiveTransition: (value: ClipTransition) => void;
  setPlaybackRate: (value: number) => void;
  renderToolControls: () => void;
  pushState: () => void;
  updateTrimMarkers: () => void;
  updateCaptions: () => void;
  applyVideoFilters: () => void;
  renderTimelineRows: () => void;
};

const SPEED_MIN = 0.25;
const SPEED_MAX = 4;
const SPEED_STEP = 0.05;
const SPEED_PRESETS = [0.5, 1, 1.5, 2] as const;
const TRANSITIONS: ClipTransition[] = [
  'none',
  'crossfade',
  'dip-to-black',
  'wipe',
  'slide',
];
const MIN_CLIP_SPAN = 0.5;

export function createTimelinePanel(deps: TimelineRendererDeps) {
  const {
    state,
    toolContainer,
    createSliderControl,
    createSelectDropdown,
    createPresetButton,
    setTrimStart,
    setTrimEnd,
    setActiveTransition,
    setPlaybackRate,
    renderToolControls,
    pushState,
    updateTrimMarkers,
  } = deps;

  function applyPlaybackRate(nextRate: number, { rerender = false } = {}) {
    const clamped = Number(clampValue(nextRate, SPEED_MIN, SPEED_MAX).toFixed(2));
    state.playbackRate = clamped;
    state.videoElement.playbackRate = clamped;
    setPlaybackRate(clamped);

    if (rerender) {
      pushState();
      renderToolControls();
    }
  }

  function applyTrimRange(
    nextStart: number,
    nextEnd: number,
    { rerender = false } = {},
  ) {
    const duration = Math.max(0, state.duration || 0);
    const minSpan = duration > 0 ? Math.min(MIN_CLIP_SPAN, duration) : 0;

    const cleanStart = clampValue(nextStart, 0, Math.max(0, duration - minSpan));
    const cleanEnd = clampValue(
      nextEnd,
      Math.min(duration, cleanStart + minSpan),
      duration || nextEnd,
    );

    state.trimStart = cleanStart;
    state.trimEnd = cleanEnd;
    setTrimStart(cleanStart);
    setTrimEnd(cleanEnd);
    updateTrimMarkers();

    if (state.videoElement.currentTime < cleanStart) {
      state.videoElement.currentTime = cleanStart;
    }

    if (rerender) {
      pushState();
      renderToolControls();
    }
  }

  function commitSegments(nextSegments: TimelineClipSegment[]) {
    state.clipSegments = [...nextSegments].sort((a, b) => a.start - b.start);
    pushState();
    renderToolControls();
  }

  function splitClipAtPlayhead() {
    if (!state.duration || state.currentTime <= 0 || state.currentTime >= state.duration) {
      return;
    }

    const target = state.clipSegments.find(
      (segment) => state.currentTime > segment.start && state.currentTime < segment.end,
    );
    if (!target) return;

    const left: TimelineClipSegment = { ...target, end: state.currentTime };
    const right: TimelineClipSegment = {
      id: Date.now(),
      start: state.currentTime,
      end: target.end,
      label: `${target.label} B`,
    };

    commitSegments([
      ...state.clipSegments.filter((segment) => segment.id !== target.id),
      left,
      right,
    ]);
  }

  function deleteCurrentClipSegment() {
    if (state.clipSegments.length <= 1) return;

    const target = state.clipSegments.find(
      (segment) => state.currentTime >= segment.start && state.currentTime < segment.end,
    );
    if (!target) return;

    commitSegments(state.clipSegments.filter((segment) => segment.id !== target.id));
  }

  function renderPlaybackSpeedControls(): HTMLElement {
    const currentEnd = state.trimEnd || state.duration;

    return div(
      { className: 'playback-speed-section' },
      p(
        { className: 'playback-rate-label' },
        `Playback Speed: ${state.playbackRate.toFixed(2)}x`,
      ),
      createSliderControl(
        'Speed (x)',
        state.playbackRate,
        SPEED_MIN,
        SPEED_MAX,
        (value) => applyPlaybackRate(value),
        SPEED_STEP,
      ),
      div(
        { className: 'timeline-button-grid speed-preset-grid' },
        ...SPEED_PRESETS.map((rate) =>
          createPresetButton(`${rate}x`, () =>
            applyPlaybackRate(rate, { rerender: true }),
          ),
        ),
      ),
      div(
        { className: 'timeline-button-grid' },
        createPresetButton('Set Start Here', () =>
          applyTrimRange(state.videoElement.currentTime, currentEnd, {
            rerender: true,
          }),
        ),
        createPresetButton('Set End Here', () =>
          applyTrimRange(state.trimStart, state.videoElement.currentTime, {
            rerender: true,
          }),
        ),
      ),
    );
  }

  function renderTimelineTab() {
    const maxTrim = Math.max(1, state.duration || 1);
    const currentEnd = state.trimEnd || state.duration;

    toolContainer.append(
      p({ className: 'timeline-panel-title' }, 'Timeline Trim & Speed'),
      createSliderControl(
        'Start Marker (s)',
        state.trimStart,
        0,
        maxTrim,
        (value) => applyTrimRange(value, currentEnd),
        0.1,
      ),
      createSliderControl(
        'End Marker (s)',
        currentEnd,
        0,
        maxTrim,
        (value) => applyTrimRange(state.trimStart, value),
        0.1,
      ),
      renderPlaybackSpeedControls(),
      div(
        { className: 'timeline-button-grid' },
        createPresetButton('Split Clip', splitClipAtPlayhead),
        createPresetButton('Delete Segment', deleteCurrentClipSegment),
      ),
      div(
        { className: 'transition-container' },
        div(
          { className: 'transition-row' },
          span({ className: 'transition-label' }, 'Transition'),
          createSelectDropdown(
            TRANSITIONS,
            state.activeTransition,
            (value) => {
              const nextTransition = value as ClipTransition;
              state.activeTransition = nextTransition;
              setActiveTransition(nextTransition);
              pushState();
            },
          ),
        ),
      ),
      p(
        { className: 'timeline-footer-note' },
        'Clip splitting currently stores timeline segment metadata. True multi-clip concatenation and ripple rendering require a multi-source export pipeline.',
      ),
    );
  }

  return {
    renderTimelineTab,
    renderPlaybackSpeedControls,
    splitClipAtPlayhead,
    deleteCurrentClipSegment,
  };
}