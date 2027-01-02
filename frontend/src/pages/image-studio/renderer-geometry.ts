import type { Geometry, ProjectState } from './types';

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizedRotation(rotation: number): number {
  return ((rotation % 360) + 360) % 360;
}

export function getGeometry(doc: ProjectState): Geometry {
  const crop = doc.crop || { x: 0, y: 0, width: doc.width, height: doc.height };
  const x = clamp(Math.round(crop.x), 0, doc.width - 1);
  const y = clamp(Math.round(crop.y), 0, doc.height - 1);
  const width = clamp(Math.round(crop.width), 1, doc.width - x);
  const height = clamp(Math.round(crop.height), 1, doc.height - y);
  const rotation = normalizedRotation(doc.rotation);
  const swapped = rotation === 90 || rotation === 270;

  return {
    crop: { x, y, width, height },
    width: swapped ? height : width,
    height: swapped ? width : height,
    rotation,
  };
}
