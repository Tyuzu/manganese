import type { MaskItem, MaskType, VideoEditorState } from '../types';
import type { VideoEditorPanelsDeps } from './shared';
import { createEntityId, createFeedbackBanner, commitPanelChange, pickFile } from './shared';
import { parseCubeLut } from '../rendering';
import { div, p } from '../../../components/ui/dom';

const ASPECT_RATIOS: Array<{ label: string; value: VideoEditorState['aspectRatio'] }> = [
  { label: '16:9 Widescreen', value: '16:9' },
  { label: '9:16 Vertical / Reels', value: '9:16' },
  { label: '1:1 Square', value: '1:1' },
  { label: '4:5 Social Feed', value: '4:5' },
];

const PREVIEW_QUALITIES: Array<{ label: string; value: VideoEditorState['previewQuality'] }> = [
  { label: 'Full 100%', value: '1' },
  { label: 'Half 50%', value: '0.5' },
  { label: 'Quarter 25%', value: '0.25' },
];

const MASK_TOOLS: Array<{ label: string; tool: MaskType }> = [
  { label: 'Circle', tool: 'circle' },
  { label: 'Rectangle', tool: 'rect' },
  { label: 'Freehand', tool: 'freehand' },
];

export function renderTransformPanel(deps: VideoEditorPanelsDeps): void {
  const {
    toolContainer, createPresetButton, setAspectRatio, setRotation, setFlipH, setFlipV,
    updateTransforms, setActiveMaskTool, setMasks, setPendingMask, applyMaskOverlay,
    setCubeLut, applyCubeLut, setPreviewQuality,
  } = deps;
  const lutFeedback = createFeedbackBanner('lut-feedback helper-text');

  const ratioGrid = div(
    { className: 'transform-grid' },
    ...ASPECT_RATIOS.map((item) => createPresetButton(item.label, () => {
      setAspectRatio(item.value);
      commitPanelChange(deps);
    })),
  );

  const transformGrid = div(
    { className: 'transform-grid mt-sm' },
    createPresetButton('Rotate 90°', () => {
      setRotation((deps.getRotation() + 90) % 360);
      updateTransforms();
      commitPanelChange(deps);
    }),
    createPresetButton('Flip Horizontal', () => {
      setFlipH(!deps.getFlipH());
      updateTransforms();
      commitPanelChange(deps);
    }),
    createPresetButton('Flip Vertical', () => {
      setFlipV(!deps.getFlipV());
      updateTransforms();
      commitPanelChange(deps);
    }),
    createPresetButton('Reset Transforms', () => {
      setRotation(0); setFlipH(false); setFlipV(false);
      updateTransforms();
      commitPanelChange(deps);
    }),
  );

  const maskToolGrid = div(
    { className: 'mask-tool-grid' },
    ...MASK_TOOLS.map((item) => createPresetButton(item.label, () => {
      setActiveMaskTool(item.tool);
      commitPanelChange(deps, true);
    })),
  );

  const lutUploadButton = createPresetButton('Import .cube LUT', () => {
    pickFile('.cube,text/plain', async (file) => {
      const parsed = parseCubeLut(await file.text());
      if (!parsed) {
        lutFeedback.setMessage('Could not parse a valid 3D LUT. Check the .cube file size and RGB data.', true);
        return;
      }
      setCubeLut(parsed);
      applyCubeLut();
      commitPanelChange(deps, true);
    });
  });

  const lutStatus = deps.getCubeLut()
    ? div({ className: 'helper-text-light' }, `Loaded LUT: ${deps.getCubeLut()!.size}³`)
    : div({ className: 'helper-text' }, 'No LUT loaded');

  toolContainer.append(
    p({ className: 'section-title' }, 'Aspect Ratio Presets'), ratioGrid,
    p({ className: 'section-title mt-lg' }, 'Rotation & Mirroring'), transformGrid,
    p({ className: 'section-title mt-lg' }, 'Shape Masks'),
    p({ className: 'helper-text' }, `Selected shape: ${deps.getActiveMaskTool()}`),
    maskToolGrid,
    div(
      { className: 'button-pair-grid' },
      createPresetButton('Add Mask', () => {
        const newMask: MaskItem = {
          id: createEntityId(), type: deps.getActiveMaskTool(), x: 50, y: 50,
          width: 45, height: 45, radius: 28, feather: 14, opacity: 0.45,
          blur: 0, color: '#a78bfa',
          points: [{ x: 25, y: 20 }, { x: 72, y: 20 }, { x: 72, y: 72 }, { x: 25, y: 72 }],
        };
        setMasks([...deps.getMasks(), newMask]);
        setPendingMask(null);
        applyMaskOverlay();
        commitPanelChange(deps);
      }),
      createPresetButton('Clear Masks', () => {
        setMasks([]); setPendingMask(null); applyMaskOverlay(); commitPanelChange(deps);
      }),
    ),
    p({ className: 'section-title mt-lg' }, '3D LUT Grade'), lutUploadButton, lutStatus, lutFeedback.el,
    p({ className: 'section-title mt-lg' }, 'Preview Quality'),
    div({ className: 'quality-grid' }, ...PREVIEW_QUALITIES.map((item) =>
      createPresetButton(item.label, () => {
        setPreviewQuality(item.value);
        commitPanelChange(deps);
      }),
    )),
    p({ className: 'helper-text' }, 'The imported LUT applies a color-matrix approximation from its RGB corner values. Reduced preview scales the render surface down and pixel-upscales it; source decode and export resolution are unchanged.'),
  );
}
