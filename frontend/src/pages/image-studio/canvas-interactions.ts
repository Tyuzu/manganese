import type { EditorDocument } from './types';
import type { EditHistory } from './history';
import { clamp } from './renderer-geometry';
import { activeMaskLayer, rebuildMaskComposite, snapshotMaskLayer } from './masks';

export interface CanvasInteractionState {
  brushActive: boolean;
  handActive: boolean;
  loupeActive: boolean;
  painting: boolean;
  panning: boolean;
  lastPaintPoint: { x: number; y: number } | null;
  lastPanPoint: { x: number; y: number } | null;
  touchPointers: Map<number, { x: number; y: number }>;
  pinchDistance: number;
  polygonPoints: Array<{ x: number; y: number }>;
  ellipseStart: { x: number; y: number } | null;
}

export function createCanvasInteractionState(): CanvasInteractionState {
  return {
    brushActive: false,
    handActive: false,
    loupeActive: false,
    painting: false,
    panning: false,
    lastPaintPoint: null,
    lastPanPoint: null,
    touchPointers: new Map(),
    pinchDistance: 0,
    polygonPoints: [],
    ellipseStart: null,
  };
}

export interface CanvasInteractionContext {
  canvas: HTMLCanvasElement;
  overlayCanvas: HTMLCanvasElement;
  loupeCanvas: HTMLCanvasElement;
  canvasFrame: HTMLDivElement;
  state: CanvasInteractionState;
  editHistory: EditHistory;
  activeDocument: () => EditorDocument | null;
  updateControls: () => void;
  updateRevision: (doc: EditorDocument) => void;
  updateMaskOverlay: (doc: EditorDocument) => void;
  scheduleRender: (delay?: number) => void;
  scheduleAutosave: () => void;
}

export function createCanvasInteractions(context: CanvasInteractionContext) {
  const { canvas, overlayCanvas, loupeCanvas, canvasFrame, state, editHistory } = context;
  const { activeDocument, updateControls, updateRevision, updateMaskOverlay, scheduleRender, scheduleAutosave } = context;

  function snapshotActiveMask(doc: EditorDocument): void {
    const layer = activeMaskLayer(doc);
    if (layer) snapshotMaskLayer(layer);
  }

  function updateMaskPoint(event: PointerEvent): void {
    const doc = activeDocument();
    if (!doc || !state.brushActive || !state.painting) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const x = ((event.clientX - rect.left) / rect.width) * doc.maskCanvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * doc.maskCanvas.height;
    const radius = doc.brushSize * (doc.maskCanvas.width / Math.max(1, rect.width));
    const layer = activeMaskLayer(doc);
    if (!layer) return;

    const ctx = layer.canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.globalCompositeOperation = doc.brushErase ? 'destination-out' : 'source-over';
    ctx.globalAlpha = Math.max(0.01, (doc.brushOpacity / 100) * (doc.brushFlow / 100));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const hardness = clamp(doc.brushHardness / 100, 0, 1);
    const drawDot = (pointX: number, pointY: number) => {
      const gradient = ctx.createRadialGradient(pointX, pointY, radius / 2 * hardness, pointX, pointY, radius / 2);
      gradient.addColorStop(0, 'rgba(255,255,255,1)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(pointX, pointY, radius / 2, 0, Math.PI * 2);
      ctx.fill();
    };

    if (!state.lastPaintPoint) drawDot(x, y);
    else {
      const distance = Math.hypot(x - state.lastPaintPoint.x, y - state.lastPaintPoint.y);
      const steps = Math.max(1, Math.ceil(distance / Math.max(1, radius * 0.15)));
      for (let index = 1; index <= steps; index++) {
        const amount = index / steps;
        drawDot(state.lastPaintPoint.x + (x - state.lastPaintPoint.x) * amount, state.lastPaintPoint.y + (y - state.lastPaintPoint.y) * amount);
      }
    }

    ctx.restore();
    state.lastPaintPoint = { x, y };
    rebuildMaskComposite(doc);
    doc.hasMask = true;
    doc.maskRevision++;
    updateMaskOverlay(doc);
    scheduleRender(90);
    scheduleAutosave();
  }

  function finishPainting(): void {
    if (!state.painting) return;
    state.painting = false;
    state.lastPaintPoint = null;
    const doc = activeDocument();
    if (doc) {
      snapshotActiveMask(doc);
      updateMaskOverlay(doc);
      scheduleRender(0);
      scheduleAutosave();
    }
  }

  function finishPanning(): void {
    if (!state.panning) return;
    state.panning = false;
    state.lastPanPoint = null;
    canvas.style.cursor = state.handActive ? 'grab' : state.brushActive ? 'crosshair' : 'default';
  }

  function updateCanvasPan(doc: EditorDocument, deltaX: number, deltaY: number): void {
    doc.panX += deltaX;
    doc.panY += deltaY;
    canvasFrame.style.transform = `translate(${doc.panX}px, ${doc.panY}px)`;
  }

  function touchPinchMetrics(): { distance: number; center: { x: number; y: number } } | null {
    if (state.touchPointers.size < 2) return null;
    const points = Array.from(state.touchPointers.values()).slice(0, 2);
    const dx = points[1].x - points[0].x;
    const dy = points[1].y - points[0].y;
    return {
      distance: Math.max(1, Math.hypot(dx, dy)),
      center: { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 },
    };
  }

  function resetTouchPinch(): void {
    state.pinchDistance = 0;
  }

  function bind(): void {
    canvas.addEventListener('pointerdown', (event) => {
      const doc = activeDocument();
      if (!doc) return;

      if (event.pointerType === 'touch') {
        event.preventDefault();
        state.touchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        canvas.setPointerCapture(event.pointerId);
        if (state.touchPointers.size === 2) {
          const pinch = touchPinchMetrics();
          if (pinch) {
            state.pinchDistance = pinch.distance;
            state.panning = false;
            state.lastPanPoint = null;
            finishPainting();
            canvas.style.cursor = 'grabbing';
          }
          return;
        }
        if (state.brushActive) {
          state.painting = true;
          state.lastPaintPoint = null;
          editHistory.push(doc);
          snapshotActiveMask(doc);
          canvas.setPointerCapture(event.pointerId);
          return;
        }
        state.panning = true;
        state.lastPanPoint = { x: event.clientX, y: event.clientY };
        canvas.style.cursor = 'grabbing';
        return;
      }

      if (state.brushActive) {
        if (doc.maskTool === 'ellipse') {
          const rect = canvas.getBoundingClientRect();
          state.ellipseStart = {
            x: (event.clientX - rect.left) / rect.width * doc.maskCanvas.width,
            y: (event.clientY - rect.top) / rect.height * doc.maskCanvas.height,
          };
          canvas.setPointerCapture(event.pointerId);
          return;
        }
        if (doc.maskTool === 'polygon') {
          const rect = canvas.getBoundingClientRect();
          state.polygonPoints.push({
            x: (event.clientX - rect.left) / rect.width * doc.maskCanvas.width,
            y: (event.clientY - rect.top) / rect.height * doc.maskCanvas.height,
          });
          if (state.polygonPoints.length >= 3 && event.detail >= 2) {
            const layer = activeMaskLayer(doc);
            if (layer) {
              editHistory.push(doc);
              snapshotActiveMask(doc);
              const ctx = layer.canvas.getContext('2d');
              ctx?.beginPath();
              ctx?.moveTo(state.polygonPoints[0].x, state.polygonPoints[0].y);
              for (const point of state.polygonPoints.slice(1)) ctx?.lineTo(point.x, point.y);
              ctx?.closePath();
              if (ctx) ctx.fillStyle = 'rgba(255,255,255,1)';
              ctx?.fill();
              rebuildMaskComposite(doc);
              doc.hasMask = true;
              updateRevision(doc);
              updateMaskOverlay(doc);
            }
            state.polygonPoints = [];
          }
          return;
        }
        state.painting = true;
        state.lastPaintPoint = null;
        editHistory.push(doc);
        snapshotActiveMask(doc);
        canvas.setPointerCapture(event.pointerId);
        updateMaskPoint(event);
        return;
      }
      if (event.button !== 0) return;
      state.panning = true;
      state.lastPanPoint = { x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = state.handActive ? 'grabbing' : 'move';
    });

    canvas.addEventListener('pointerleave', () => { loupeCanvas.style.display = 'none'; });

    canvas.addEventListener('pointermove', (event) => {
      if (state.loupeActive) drawLoupe(event);
      const doc = activeDocument();
      if (!doc) return;

      if (event.pointerType === 'touch') {
        const previous = state.touchPointers.get(event.pointerId);
        if (!previous) return;
        state.touchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (state.touchPointers.size >= 2) {
          event.preventDefault();
          const pinch = touchPinchMetrics();
          if (!pinch || state.pinchDistance <= 0) {
            state.pinchDistance = pinch?.distance || 0;
            return;
          }
          const oldZoom = doc.zoom;
          const distanceRatio = pinch.distance / state.pinchDistance;
          const nextZoom = clamp(oldZoom * distanceRatio, 0.25, 4);
          const frameRect = canvasFrame.getBoundingClientRect();
          const scrollRect = canvas.parentElement?.getBoundingClientRect();
          if (scrollRect) {
            const zoomRatio = nextZoom / oldZoom;
            const frameCenterX = frameRect.left + frameRect.width / 2;
            const frameCenterY = frameRect.top + frameRect.height / 2;
            const scrollCenterX = scrollRect.left + scrollRect.width / 2;
            const scrollCenterY = scrollRect.top + scrollRect.height / 2;
            const localX = pinch.center.x - frameCenterX;
            const localY = pinch.center.y - frameCenterY;
            doc.zoom = nextZoom;
            doc.panX = pinch.center.x - scrollCenterX - localX * zoomRatio;
            doc.panY = pinch.center.y - scrollCenterY - localY * zoomRatio;
          } else doc.zoom = nextZoom;
          state.pinchDistance = pinch.distance;
          state.panning = false;
          state.lastPanPoint = null;
          state.painting = false;
          updateControls();
          return;
        }
        if (state.brushActive && state.painting) {
          event.preventDefault();
          updateMaskPoint(event);
        } else if (state.panning && state.lastPanPoint) {
          event.preventDefault();
          updateCanvasPan(doc, event.clientX - state.lastPanPoint.x, event.clientY - state.lastPanPoint.y);
          state.lastPanPoint = { x: event.clientX, y: event.clientY };
        }
        return;
      }

      if (state.ellipseStart && state.brushActive && doc.maskTool === 'ellipse') {
        event.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const end = {
          x: (event.clientX - rect.left) / rect.width * doc.maskCanvas.width,
          y: (event.clientY - rect.top) / rect.height * doc.maskCanvas.height,
        };
        updateMaskOverlay(doc);
        const ctx = overlayCanvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.95)';
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.ellipse(
            (state.ellipseStart.x + end.x) / 2 * overlayCanvas.width / doc.maskCanvas.width,
            (state.ellipseStart.y + end.y) / 2 * overlayCanvas.height / doc.maskCanvas.height,
            Math.abs(end.x - state.ellipseStart.x) / 2 * overlayCanvas.width / doc.maskCanvas.width,
            Math.abs(end.y - state.ellipseStart.y) / 2 * overlayCanvas.height / doc.maskCanvas.height,
            0, 0, Math.PI * 2,
          );
          ctx.stroke();
          ctx.restore();
        }
        return;
      }
      if (state.painting && state.brushActive) {
        event.preventDefault();
        updateMaskPoint(event);
        return;
      }
      if (state.panning && state.lastPanPoint) {
        event.preventDefault();
        updateCanvasPan(doc, event.clientX - state.lastPanPoint.x, event.clientY - state.lastPanPoint.y);
        state.lastPanPoint = { x: event.clientX, y: event.clientY };
      }
    });

    canvas.addEventListener('pointerup', (event) => {
      state.touchPointers.delete(event.pointerId);
      const doc = activeDocument();
      const layer = doc ? activeMaskLayer(doc) : null;
      if (state.ellipseStart && doc && doc.maskTool === 'ellipse') {
        const rect = canvas.getBoundingClientRect();
        const end = {
          x: (event.clientX - rect.left) / rect.width * doc.maskCanvas.width,
          y: (event.clientY - rect.top) / rect.height * doc.maskCanvas.height,
        };
        if (layer) {
          editHistory.push(doc);
          snapshotActiveMask(doc);
          const ctx = layer.canvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.fillStyle = doc.brushErase ? 'rgba(0,0,0,1)' : 'rgba(255,255,255,1)';
            ctx.globalCompositeOperation = doc.brushErase ? 'destination-out' : 'source-over';
            ctx.beginPath();
            ctx.ellipse(
              (state.ellipseStart.x + end.x) / 2,
              (state.ellipseStart.y + end.y) / 2,
              Math.abs(end.x - state.ellipseStart.x) / 2,
              Math.abs(end.y - state.ellipseStart.y) / 2,
              0, 0, Math.PI * 2,
            );
            ctx.fill();
            ctx.restore();
          }
          rebuildMaskComposite(doc);
          doc.hasMask = true;
          updateRevision(doc);
          updateMaskOverlay(doc);
        }
        state.ellipseStart = null;
      }
      if (state.touchPointers.size < 2 && doc) scheduleAutosave();
      finishPainting();
      if (event.pointerType !== 'touch' || state.touchPointers.size === 0) finishPanning();
    });

    canvas.addEventListener('pointercancel', (event) => {
      state.touchPointers.delete(event.pointerId);
      resetTouchPinch();
      finishPainting();
      finishPanning();
    });
    canvas.addEventListener('lostpointercapture', () => {
      resetTouchPinch();
      finishPainting();
      finishPanning();
      loupeCanvas.style.display = 'none';
    });
    canvas.addEventListener('wheel', (event) => {
      const doc = activeDocument();
      if (!doc) return;
      event.preventDefault();
      const previousZoom = doc.zoom;
      const nextZoom = clamp(doc.zoom * (event.deltaY < 0 ? 1.12 : 0.88), 0.25, 4);
      if (nextZoom === previousZoom) return;
      const ratio = nextZoom / previousZoom;
      doc.zoom = nextZoom;
      doc.panX *= ratio;
      doc.panY *= ratio;
      updateControls();
      updateRevision(doc);
    }, { passive: false });
  }

  function drawLoupe(event: PointerEvent): void {
    const rect = canvas.getBoundingClientRect();
    const localX = event.clientX - rect.left;
    const localY = event.clientY - rect.top;
    if (rect.width > 0 && rect.height > 0 && localX >= 0 && localY >= 0 && localX <= rect.width && localY <= rect.height) {
      const frameRect = canvasFrame.getBoundingClientRect();
      const size = loupeCanvas.offsetWidth || 160;
      loupeCanvas.style.left = `${event.clientX - frameRect.left - size / 2}px`;
      loupeCanvas.style.top = `${event.clientY - frameRect.top - size / 2}px`;
      loupeCanvas.style.display = 'block';
      const context = loupeCanvas.getContext('2d');
      if (context) {
        const sourceX = localX / rect.width * canvas.width;
        const sourceY = localY / rect.height * canvas.height;
        const sourceSize = Math.max(20, Math.min(canvas.width, canvas.height, loupeCanvas.width / 2));
        const sourceLeft = Math.max(0, Math.min(canvas.width - sourceSize, sourceX - sourceSize / 2));
        const sourceTop = Math.max(0, Math.min(canvas.height - sourceSize, sourceY - sourceSize / 2));
        context.clearRect(0, 0, loupeCanvas.width, loupeCanvas.height);
        context.save();
        context.beginPath();
        context.arc(loupeCanvas.width / 2, loupeCanvas.height / 2, loupeCanvas.width / 2 - 2, 0, Math.PI * 2);
        context.clip();
        context.drawImage(canvas, sourceLeft, sourceTop, sourceSize, sourceSize, 0, 0, loupeCanvas.width, loupeCanvas.height);
        context.restore();
        context.beginPath();
        context.arc(loupeCanvas.width / 2, loupeCanvas.height / 2, loupeCanvas.width / 2 - 2, 0, Math.PI * 2);
        context.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        context.lineWidth = 2;
        context.stroke();
      }
    } else loupeCanvas.style.display = 'none';
  }

  return { bind, finishPainting, finishPanning };
}
