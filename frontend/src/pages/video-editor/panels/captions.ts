import type { CaptionTrack, TimedCaption } from '../types';
import type { VideoEditorPanelsDeps } from './shared';
import { createEntityId, createFeedbackBanner, commitPanelChange, pickFile } from './shared';
import { cloneCaptionSegments } from '../utils';
import { div, input, label, p } from '../../../components/ui/dom';

const FONT_WEIGHTS = ['400', '500', '600', '700', '800', '900'];
const CAPTION_BACKGROUNDS = [
  'transparent',
  'rgba(0,0,0,0.4)',
  'rgba(0,0,0,0.6)',
  'rgba(0,0,0,0.8)',
  'rgba(255,255,255,0.6)',
];

export function renderCaptionsPanel(deps: VideoEditorPanelsDeps): void {
  const {
    toolContainer, setCaptionTracks, setCaptionSegments, setCaptionText,
    setActiveCaptionTrackId, setCaptionSize, setCaptionWeight, setCaptionBg,
    setCaptionShadow, setCaptionX, setCaptionY, syncCurrentCaptionTrack,
    applyActiveCaptionEdits, updateCaptions, ensureCaptionTrack,
    getCurrentCaptionStyle, createSliderControl, createSelectDropdown,
    createPresetButton, importSubtitleFile, exportSubtitleFile,
  } = deps;
  const feedback = createFeedbackBanner('caption-feedback helper-text');

  let currentTracks = deps.getCaptionTracks();
  if (currentTracks.length === 0) {
    currentTracks = [{
      id: createEntityId(), label: 'Primary Captions', color: '#a78bfa', enabled: true,
      segments: cloneCaptionSegments(deps.getCaptionSegments()),
    }];
    setCaptionTracks(currentTracks);
  }

  const activeTrack = currentTracks.find((track) => track.id === deps.getActiveCaptionTrackId()) ?? currentTracks[0];
  if (activeTrack && activeTrack.id !== deps.getActiveCaptionTrackId()) {
    setActiveCaptionTrackId(activeTrack.id);
    setCaptionSegments(cloneCaptionSegments(activeTrack.segments));
  }

  const textInput = input({
    type: 'text', placeholder: 'Subtitle / caption text...', value: deps.getCaptionText(),
    className: 'caption-text-input',
    oninput: (event: Event) => {
      setCaptionText((event.target as HTMLInputElement).value);
      applyActiveCaptionEdits(true, false);
      updateCaptions();
    },
    onchange: () => { syncCurrentCaptionTrack(); commitPanelChange(deps); },
  });

  const weightDropdown = createSelectDropdown(FONT_WEIGHTS, deps.getCaptionWeight(), (value) => {
    setCaptionWeight(value); applyActiveCaptionEdits(false, true); updateCaptions(); commitPanelChange(deps);
  });
  const backgroundDropdown = createSelectDropdown(CAPTION_BACKGROUNDS, deps.getCaptionBg(), (value) => {
    setCaptionBg(value); applyActiveCaptionEdits(false, true); updateCaptions(); commitPanelChange(deps);
  });
  const trackDropdown = createSelectDropdown(
    currentTracks.map((track) => track.label),
    activeTrack?.label ?? 'Primary Captions',
    (value) => {
      const chosenTrack = currentTracks.find((track) => track.label === value);
      if (!chosenTrack) return;
      setActiveCaptionTrackId(chosenTrack.id);
      setCaptionSegments(cloneCaptionSegments(chosenTrack.segments));
      setCaptionText(chosenTrack.segments[0]?.text ?? deps.getCaptionText());
      updateCaptions();
      deps.renderToolControls();
    },
  );

  toolContainer.append(
    p({ className: 'section-title' }, 'Timed Subtitles & Overlay Text'),
    div(
      { className: 'caption-container' },
      div({ className: 'caption-field-group' }, label({ className: 'caption-label' }, 'Active Caption Track'), trackDropdown),
      div(
        { className: 'button-pair-grid' },
        createPresetButton('New Track', () => {
          const nextId = createEntityId();
          const newTrack: CaptionTrack = { id: nextId, label: `Captions ${currentTracks.length + 1}`, color: '#c084fc', enabled: true, segments: [] };
          setCaptionTracks([...currentTracks, newTrack]);
          setActiveCaptionTrackId(nextId); setCaptionSegments([]); setCaptionText('');
          updateCaptions(); commitPanelChange(deps, true);
        }),
        createPresetButton('Remove Track', () => {
          if (currentTracks.length <= 1) {
            setCaptionTracks(currentTracks.map((track) => ({ ...track, segments: [] })));
            setCaptionSegments([]); setCaptionText(''); updateCaptions(); commitPanelChange(deps, true);
            return;
          }
          const nextTracks = currentTracks.filter((track) => track.id !== activeTrack.id);
          setCaptionTracks(nextTracks); setActiveCaptionTrackId(nextTracks[0].id);
          setCaptionSegments(cloneCaptionSegments(nextTracks[0].segments));
          setCaptionText(nextTracks[0].segments[0]?.text ?? '');
          updateCaptions(); commitPanelChange(deps, true);
        }),
      ),
      div({}, label({ className: 'caption-label' }, 'Caption Content'), textInput),
      createSliderControl('Font Size (px)', deps.getCaptionSize(), 12, 64, (value) => {
        setCaptionSize(value); applyActiveCaptionEdits(false, true); updateCaptions();
      }),
      div({ className: 'caption-field-group' }, label({ className: 'caption-label' }, 'Font Weight'), weightDropdown),
      div({ className: 'caption-field-group' }, label({ className: 'caption-label' }, 'Caption Background'), backgroundDropdown),
      div(
        { className: 'button-pair-grid' },
        createPresetButton('Toggle Shadow', () => {
          setCaptionShadow(!deps.getCaptionShadow()); applyActiveCaptionEdits(false, true); updateCaptions(); commitPanelChange(deps);
        }),
        createPresetButton('Center Position', () => {
          setCaptionX(50); setCaptionY(85); applyActiveCaptionEdits(false, true); updateCaptions(); commitPanelChange(deps);
        }),
      ),
      div(
        { className: 'button-pair-grid' },
        createPresetButton('Add Timed Cue', () => {
          const start = Math.max(0, deps.getCurrentTime());
          const duration = deps.getDuration();
          const end = Math.min(duration || start + 3, start + 3);
          if (end <= start) {
            feedback.setMessage('Move the playhead earlier to create a timed cue.', true); return;
          }
          const track = ensureCaptionTrack();
          const nextId = Math.max(0, ...track.segments.map((segment) => segment.id)) + 1;
          const cue: TimedCaption = { id: nextId, start, end, text: deps.getCaptionText() || 'New caption', style: getCurrentCaptionStyle() };
          const nextSegments = [...track.segments, cue].sort((a, b) => a.start - b.start);
          track.segments = nextSegments;
          setCaptionSegments(cloneCaptionSegments(nextSegments));
          feedback.setMessage(`Added cue (${start.toFixed(1)}s – ${end.toFixed(1)}s)`);
          updateCaptions(); commitPanelChange(deps, true);
        }),
        createPresetButton('Clear Cues', () => {
          const track = ensureCaptionTrack(); track.segments = [];
          setCaptionSegments([]); setCaptionText('');
          feedback.setMessage('Cleared all cues on this track');
          updateCaptions(); commitPanelChange(deps, true);
        }),
      ),
      div(
        { className: 'button-pair-grid' },
        createPresetButton('Import SRT/VTT', () => {
          pickFile('.srt,.vtt,text/plain', async (file) => { await importSubtitleFile(file); });
        }),
        createPresetButton('Export .SRT', exportSubtitleFile),
      ),
      feedback.el,
    ),
  );
}
