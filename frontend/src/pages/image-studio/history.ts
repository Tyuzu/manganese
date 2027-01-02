import type { EditorDocument, ProjectState } from './types';
import { stateFromDocument } from './project-state';

export type EditSnapshot = {
  state: ProjectState;
  maskLayers: Array<{ id: string; name: string; enabled: boolean; inverted: boolean; feather: number; canvas: HTMLCanvasElement }>;
  activeMaskId: string;
  hasMask: boolean;
};

function cloneCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  canvas.getContext('2d')?.drawImage(source, 0, 0);
  return canvas;
}

export function snapshotDocument(doc: EditorDocument): EditSnapshot {
  return {
    state: stateFromDocument(doc),
    maskLayers: doc.maskLayers.map((layer) => ({
      id: layer.id,
      name: layer.name,
      enabled: layer.enabled,
      inverted: layer.inverted,
      feather: layer.feather,
      canvas: cloneCanvas(layer.canvas),
    })),
    activeMaskId: doc.activeMaskId,
    hasMask: doc.hasMask,
  };
}

export function restoreDocument(doc: EditorDocument, snapshot: EditSnapshot): void {
  const restored = snapshot.state;
  Object.assign(doc, {
    name: restored.name,
    filters: { ...restored.filters },
    adjustmentLayers: restored.adjustmentLayers.map((layer) => ({ ...layer, filters: { ...layer.filters } })),
    crop: restored.crop ? { ...restored.crop } : null,
    rotation: restored.rotation,
    flipX: restored.flipX,
    flipY: restored.flipY,
    zoom: restored.zoom,
    panX: restored.panX,
    panY: restored.panY,
    brushSize: restored.brushSize,
    brushHardness: restored.brushHardness,
    brushOpacity: restored.brushOpacity,
    brushFlow: restored.brushFlow,
    brushErase: restored.brushErase,
    maskTool: restored.maskTool,
    maskEnabled: restored.maskEnabled,
    text: restored.text,
  });
  doc.maskLayers = snapshot.maskLayers.map((layer) => ({
    id: layer.id,
    name: layer.name,
    enabled: layer.enabled,
    inverted: layer.inverted,
    feather: layer.feather,
    canvas: cloneCanvas(layer.canvas),
    history: [],
  }));
  doc.activeMaskId = snapshot.activeMaskId;
  doc.hasMask = snapshot.hasMask;

  const composite = doc.maskCanvas.getContext('2d');
  if (composite) {
    composite.clearRect(0, 0, doc.maskCanvas.width, doc.maskCanvas.height);
    for (const layer of doc.maskLayers) {
      if (layer.enabled) composite.drawImage(layer.canvas, 0, 0);
    }
  }
}

export class EditHistory {
  private undoStack = new Map<string, EditSnapshot[]>();
  private redoStack = new Map<string, EditSnapshot[]>();
  private readonly limit = 30;

  push(doc: EditorDocument): void {
    const undo = this.undoStack.get(doc.id) || [];
    undo.push(snapshotDocument(doc));
    if (undo.length > this.limit) undo.shift();
    this.undoStack.set(doc.id, undo);
    this.redoStack.set(doc.id, []);
  }

  undo(doc: EditorDocument): boolean {
    const undo = this.undoStack.get(doc.id) || [];
    const snapshot = undo.pop();
    if (!snapshot) return false;
    const redo = this.redoStack.get(doc.id) || [];
    redo.push(snapshotDocument(doc));
    this.redoStack.set(doc.id, redo);
    restoreDocument(doc, snapshot);
    return true;
  }

  redo(doc: EditorDocument): boolean {
    const redo = this.redoStack.get(doc.id) || [];
    const snapshot = redo.pop();
    if (!snapshot) return false;
    const undo = this.undoStack.get(doc.id) || [];
    undo.push(snapshotDocument(doc));
    this.undoStack.set(doc.id, undo);
    restoreDocument(doc, snapshot);
    return true;
  }

  clear(docId: string): void {
    this.undoStack.delete(docId);
    this.redoStack.delete(docId);
  }

  canUndo(docId: string): boolean {
    return (this.undoStack.get(docId)?.length || 0) > 0;
  }

  canRedo(docId: string): boolean {
    return (this.redoStack.get(docId)?.length || 0) > 0;
  }
}
