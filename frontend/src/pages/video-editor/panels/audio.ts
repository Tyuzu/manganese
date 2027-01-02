import type { AudioTrack } from '../types';
import type { VideoEditorPanelsDeps } from './shared';
import { createEntityId, commitPanelChange, pickFile } from './shared';
import { fileToDataUrl } from '../storage';
import { button, div, p, span } from '../../../components/ui/dom';

export function renderAudioPanel(deps: VideoEditorPanelsDeps): void {
  const {
    toolContainer, setVolume, videoElement, volumeSlider, syncAudioTracks,
    setAudioTracks, createSliderControl, createPresetButton,
  } = deps;

  const applyMasterVolume = (nextVolume: number, rerender = false) => {
    const clamped = Math.max(0, Math.min(1, nextVolume));
    setVolume(clamped);
    videoElement.volume = clamped;
    volumeSlider.value = String(clamped);
    syncAudioTracks();
    if (rerender) commitPanelChange(deps, true);
  };

  const addAudioTrack = () => {
    pickFile('audio/*,video/*', async (file) => {
      const dataUrl = await fileToDataUrl(file);
      const nextTrack: AudioTrack = {
        id: createEntityId(),
        label: file.name.replace(/\.[^.]+$/, ''),
        fileName: file.name,
        dataUrl,
        volume: 1,
        trimStart: 0,
        trimEnd: deps.getDuration() || 0,
        enabled: true,
      };
      setAudioTracks([...deps.getAudioTracks(), nextTrack]);
      syncAudioTracks();
      commitPanelChange(deps, true);
    });
  };

  const trackList = div(
    { className: 'audio-track-list' },
    ...deps.getAudioTracks().map((track) => div(
      { className: 'audio-track-card' },
      div(
        { className: 'audio-track-header' },
        span({ className: 'audio-track-label' }, track.label),
        button({
          type: 'button', className: 'editor-preset-btn audio-track-toggle-btn',
          onclick: () => {
            setAudioTracks(deps.getAudioTracks().map((item) =>
              item.id === track.id ? { ...item, enabled: !item.enabled } : item,
            ));
            syncAudioTracks();
            commitPanelChange(deps, true);
          },
        }, track.enabled ? 'Mute' : 'Enable'),
        button({
          type: 'button', className: 'remove-track-btn',
          onclick: () => {
            setAudioTracks(deps.getAudioTracks().filter((item) => item.id !== track.id));
            syncAudioTracks();
            commitPanelChange(deps, true);
          },
        }, 'Remove'),
      ),
      createSliderControl('Level (%)', track.volume * 100, 0, 200, (value) => {
        const clampedLevel = Math.max(0, Math.min(2, value / 100));
        setAudioTracks(deps.getAudioTracks().map((item) =>
          item.id === track.id ? { ...item, volume: clampedLevel } : item,
        ));
        syncAudioTracks();
        commitPanelChange(deps);
      }),
    )),
  );

  toolContainer.append(
    p({ className: 'section-title' }, 'Master Audio Controls'),
    createSliderControl('Volume (%)', deps.getVolume() * 100, 0, 100, (value) => applyMasterVolume(value / 100)),
    div(
      { className: 'button-pair-grid' },
      createPresetButton('Mute Audio', () => applyMasterVolume(0, true)),
      createPresetButton('Full Volume', () => applyMasterVolume(1, true)),
    ),
    div(
      { className: 'audio-layers-section' },
      p({ className: 'section-title' }, 'Audio Layers'),
      createPresetButton('Add Audio Track', addAudioTrack),
      deps.getAudioTracks().length ? trackList : null,
    ),
  );
}
