import { div } from '../../components/ui/dom';
import type { MaskItem, VideoEditorState, VideoFilters } from './types';
import { clampValue } from './utils';
import { cubeLutToColorMatrix } from './rendering';

export interface PreviewEffectsContext {
  videoElement: HTMLVideoElement;
  videoContainer: HTMLDivElement;
  maskOverlay: HTMLElement;
  getPendingMask: () => MaskItem | null;
  getMasks: () => MaskItem[];
  getPreviewQuality: () => VideoEditorState['previewQuality'];
  getFlipH: () => boolean;
  getFlipV: () => boolean;
  getZoomLevel: () => number;
  getPanX: () => number;
  getPanY: () => number;
  getRotation: () => number;
  getFilters: () => VideoFilters;
  getCubeLut: () => VideoEditorState['cubeLut'];
  clampViewportZoom: () => void;
}

export function createPreviewEffects(context: PreviewEffectsContext) {
  const {
    videoElement, videoContainer, maskOverlay, getPendingMask, getMasks,
    getPreviewQuality, getFlipH, getFlipV, getZoomLevel, getPanX, getPanY,
    getRotation, getFilters, getCubeLut, clampViewportZoom,
  } = context;

  function applyMaskOverlay(): void {
    const pendingMask = getPendingMask();
    const masks = getMasks();
    const visibleMasks = pendingMask
      ? [...masks.filter((mask) => mask.id !== pendingMask.id), pendingMask]
      : masks;
    maskOverlay.replaceChildren();
    if (!visibleMasks.length) {
      maskOverlay.classList.add('hidden-state');
      return;
    }
    maskOverlay.classList.remove('hidden-state');
    for (const mask of visibleMasks) {
      const element = div({
        className: 'mask-overlay-item',
        style: [
          'position:absolute',
          `left:${mask.x}%`,
          `top:${mask.y}%`,
          `width:${Math.max(1, mask.width)}%`,
          `height:${Math.max(1, mask.height)}%`,
          `opacity:${clampValue(mask.opacity, 0, 1)}`,
          `background:${mask.color}22`,
          `border:2px solid ${mask.color}`,
          `border-radius:${mask.type === 'circle' ? '50%' : '12px'}`,
          `box-shadow:0 0 ${Math.max(0, mask.blur)}px ${mask.color}`,
          `filter:blur(${Math.min(Math.max(mask.blur, 0), 12)}px)`,
          'transform:translate(-50%,-50%)',
        ].join(';'),
      });
      if (mask.type === 'freehand' && mask.points.length > 2) {
        element.style.clipPath = `polygon(${mask.points.map((point) => `${point.x}% ${point.y}%`).join(',')})`;
      }
      maskOverlay.append(element);
    }
  }

  function applyVideoFilters(): void {
    const qualityScale = Number(getPreviewQuality());
    const upscaleForPreview = 1 / qualityScale;
    const scaleX = (getFlipH() ? -1 : 1) * getZoomLevel() * upscaleForPreview;
    const scaleY = (getFlipV() ? -1 : 1) * getZoomLevel() * upscaleForPreview;
    const filters = getFilters();
    const brightness = clampValue(filters.brightness * (filters.exposure / 100), 0, 200);
    const contrast = clampValue(filters.contrast, 0, 250);
    const saturation = clampValue(filters.saturate, 0, 250);
    const filterStack = [
      `brightness(${brightness}%)`,
      `contrast(${contrast}%)`,
      `saturate(${saturation}%)`,
      `hue-rotate(${filters.temperature + filters.tint}deg)`,
      `blur(${clampValue(filters.blur, 0, 20)}px)`,
      `grayscale(${clampValue(filters.grayscale, 0, 100)}%)`,
      `sepia(${clampValue(filters.sepia, 0, 100)}%)`,
    ];
    if (getCubeLut()) filterStack.push('url(#video-editor-cube-lut)');
    videoElement.style.filter = filterStack.join(' ');
    videoElement.style.transform = [
      `translate(${getPanX()}px, ${getPanY()}px)`,
      `rotate(${getRotation()}deg)`,
      `scale(${scaleX}, ${scaleY})`,
    ].join(' ');
    videoElement.style.width = qualityScale < 1 ? `${qualityScale * 100}%` : '';
    videoElement.style.height = qualityScale < 1 ? `${qualityScale * 100}%` : '';
    videoElement.style.imageRendering = qualityScale < 1 ? 'pixelated' : 'auto';
    applyMaskOverlay();
  }

  function applyCubeLut(): void {
    const existing = videoContainer.querySelector('#video-editor-cube-lut-defs');
    existing?.remove();
    const cubeLut = getCubeLut();
    if (!cubeLut) {
      applyVideoFilters();
      return;
    }
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'video-editor-cube-lut-defs';
    svg.setAttribute('aria-hidden', 'true');
    svg.style.position = 'absolute';
    svg.style.width = '0';
    svg.style.height = '0';
    const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
    filter.id = 'video-editor-cube-lut';
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    const matrix = document.createElementNS('http://www.w3.org/2000/svg', 'feColorMatrix');
    matrix.setAttribute('type', 'matrix');
    matrix.setAttribute('values', cubeLutToColorMatrix(cubeLut).join(' '));
    filter.append(matrix);
    svg.append(filter);
    videoContainer.append(svg);
    applyVideoFilters();
  }

  function updateTransforms(): void {
    clampViewportZoom();
    applyVideoFilters();
  }

  return { applyMaskOverlay, applyVideoFilters, applyCubeLut, updateTransforms };
}
