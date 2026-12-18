import { clampValue } from './utils';
import {
  clampViewportZoom as constrainViewportZoom,
  setPreviewInteractionState,
  zoomViewport as applyViewportZoom,
} from './preview';

export type VideoPreviewInteractionDeps = {
  videoElement: HTMLVideoElement;
  videoContainer: HTMLDivElement;
  captionOverlay: HTMLElement;
  interactionToggleButton: HTMLButtonElement;
  viewportZoom: {
    zoomLevel: number;
    panX: number;
    panY: number;
    isDragging: boolean;
    startX: number;
    startY: number;
  };
  getInteractionMode: () => boolean;
  setInteractionMode: (enabled: boolean) => void;
  getCaptionX: () => number;
  setCaptionX: (value: number) => void;
  getCaptionY: () => number;
  setCaptionY: (value: number) => void;
  pushState: () => void;
  applyVideoFilters: () => void;
};

export function bindVideoPreviewInteraction(deps: VideoPreviewInteractionDeps) {
  let isDraggingCaption = false;
  let captionDragOffsetX = 0;
  let captionDragOffsetY = 0;
  let captionPointerId: number | null = null;
  let panPointerId: number | null = null;
  const activePointers = new Map<number, { x: number; y: number }>();
  let pinchStartDistance = 0;

  deps.captionOverlay.style.touchAction = 'none';

  const updateInteractionMode = (enabled: boolean) => {
    deps.setInteractionMode(enabled);
    deps.videoContainer.style.touchAction = enabled ? 'none' : '';
    deps.captionOverlay.style.touchAction = enabled ? '' : 'none';
    setPreviewInteractionState(
      enabled,
      deps.interactionToggleButton,
      deps.viewportZoom,
    );
  };

  const clampViewportZoom = () => {
    constrainViewportZoom(
      deps.videoElement,
      deps.videoContainer,
      deps.viewportZoom,
    );
  };

  const zoomViewport = (factor: number, x?: number, y?: number) => {
    applyViewportZoom(
      deps.videoElement,
      deps.videoContainer,
      deps.viewportZoom,
      factor,
      () => deps.applyVideoFilters(),
      x,
      y,
    );
  };

  deps.interactionToggleButton.onclick = () => {
    updateInteractionMode(!deps.getInteractionMode());
  };

  const capturePointer = (element: HTMLElement, pointerId: number) => {
    try {
      element.setPointerCapture(pointerId);
    } catch {
      // Pointer capture is unavailable in some test and embedded browsers.
    }
  };

  const getPointer = (event: PointerEvent) => ({
    x: event.clientX,
    y: event.clientY,
  });

  const onCaptionPointerDown = (event: PointerEvent) => {
    if (deps.getInteractionMode()) return;

    isDraggingCaption = true;
    captionPointerId = event.pointerId;
    capturePointer(deps.captionOverlay, event.pointerId);

    const rect = deps.captionOverlay.getBoundingClientRect();

    captionDragOffsetX = event.clientX - rect.left;
    captionDragOffsetY = event.clientY - rect.top;

    event.stopPropagation();
  };

  const onCaptionPointerMove = (event: PointerEvent) => {
    if (!isDraggingCaption || event.pointerId !== captionPointerId) return;

    const parentRect = deps.videoContainer.getBoundingClientRect();

    deps.setCaptionX(
      clampValue(
        ((event.clientX - captionDragOffsetX - parentRect.left) /
          parentRect.width) *
          100,
        0,
        100,
      ),
    );

    deps.setCaptionY(
      clampValue(
        ((event.clientY - captionDragOffsetY - parentRect.top) /
          parentRect.height) *
          100,
        0,
        100,
      ),
    );

    deps.captionOverlay.style.left = `${deps.getCaptionX()}%`;
    deps.captionOverlay.style.top = `${deps.getCaptionY()}%`;
    deps.captionOverlay.style.transform = 'translate(-50%, -50%)';
  };

  const finishCaptionDrag = (event: PointerEvent) => {
    if (!isDraggingCaption || event.pointerId !== captionPointerId) return;

    isDraggingCaption = false;
    captionPointerId = null;
    deps.pushState();
  };

  deps.captionOverlay.addEventListener('pointerdown', onCaptionPointerDown);
  deps.captionOverlay.addEventListener('pointermove', onCaptionPointerMove);
  deps.captionOverlay.addEventListener('pointerup', finishCaptionDrag);
  deps.captionOverlay.addEventListener('pointercancel', finishCaptionDrag);

  deps.videoContainer.onwheel = (event: WheelEvent) => {
    if (!deps.videoElement.src || !deps.getInteractionMode()) return;

    event.preventDefault();

    zoomViewport(
      event.deltaY < 0 ? 1.12 : 0.88,
      event.clientX,
      event.clientY,
    );
  };

  const getPointerDistance = () => {
    const [first, second] = [...activePointers.values()];
    return Math.hypot(second.x - first.x, second.y - first.y);
  };

  deps.videoContainer.addEventListener('pointerdown', (event: PointerEvent) => {
    if (
      !deps.videoElement.src ||
      !deps.getInteractionMode()
    ) {
      return;
    }

    activePointers.set(event.pointerId, getPointer(event));
    capturePointer(deps.videoContainer, event.pointerId);

    if (activePointers.size === 2) {
      panPointerId = null;
      deps.viewportZoom.isDragging = false;
      pinchStartDistance = getPointerDistance();
      event.preventDefault();
      return;
    }

    if (activePointers.size !== 1 || deps.viewportZoom.zoomLevel <= 1) return;

    deps.viewportZoom.isDragging = true;
    panPointerId = event.pointerId;
    deps.viewportZoom.startX = event.clientX - deps.viewportZoom.panX;
    deps.viewportZoom.startY = event.clientY - deps.viewportZoom.panY;
    event.preventDefault();
  });

  deps.videoContainer.addEventListener('pointermove', (event: PointerEvent) => {
    if (!activePointers.has(event.pointerId)) return;
    activePointers.set(event.pointerId, getPointer(event));

    if (activePointers.size === 2 && pinchStartDistance > 0) {
      const [first, second] = [...activePointers.values()];
      const centerX = (first.x + second.x) / 2;
      const centerY = (first.y + second.y) / 2;
      zoomViewport(
        getPointerDistance() / pinchStartDistance,
        centerX,
        centerY,
      );
      pinchStartDistance = getPointerDistance();
      event.preventDefault();
      return;
    }

    if (
      !deps.getInteractionMode() ||
      !deps.viewportZoom.isDragging ||
      event.pointerId !== panPointerId ||
      !deps.videoElement.src ||
      deps.viewportZoom.zoomLevel <= 1
    ) {
      return;
    }

    event.preventDefault();
    deps.viewportZoom.panX = event.clientX - deps.viewportZoom.startX;
    deps.viewportZoom.panY = event.clientY - deps.viewportZoom.startY;

    clampViewportZoom();
    deps.applyVideoFilters();
  });

  const finishPreviewPointer = (event: PointerEvent) => {
    activePointers.delete(event.pointerId);
    if (event.pointerId === panPointerId) panPointerId = null;
    deps.viewportZoom.isDragging = false;
    if (activePointers.size < 2) {
      pinchStartDistance = 0;
    }
  };

  deps.videoContainer.addEventListener('pointerup', finishPreviewPointer);
  deps.videoContainer.addEventListener('pointercancel', finishPreviewPointer);

  return {
    setInteractionMode: updateInteractionMode,
    zoomViewport,
    clampViewportZoom,
  };
}
