import { describe, expect, it } from 'vitest';
import type { ScannedPage } from './types';

import { getPageCropBounds, getValidCropCorners } from './utils';

describe('scan crop utilities', () => {
  it('resets saved crop bounds with a collapsed edge', () => {
    const corners: ScannedPage['corners'] = [
      { x: 0.89, y: 0.26 },
      { x: 0.89, y: 0.26 },
      { x: 1, y: 0.9 },
      { x: 0, y: 0.99 },
    ];

    expect(getValidCropCorners(corners)).toEqual([
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.1, y: 0.9 },
    ]);
  });

  it('keeps a valid custom quadrilateral', () => {
    const corners: ScannedPage['corners'] = [
      { x: 0.12, y: 0.08 },
      { x: 0.88, y: 0.12 },
      { x: 0.91, y: 0.9 },
      { x: 0.08, y: 0.86 },
    ];

    expect(getValidCropCorners(corners)).toBe(corners);
  });

  it('derives an active crop rectangle', () => {
    expect(
      getPageCropBounds(
        {
          corners: [
            { x: 0.1, y: 0.1 },
            { x: 0.9, y: 0.1 },
            { x: 0.9, y: 0.9 },
            { x: 0.1, y: 0.9 },
          ],
        },
        1000,
        800
      )
    ).toEqual({ x: 100, y: 80, width: 800, height: 640 });
  });

  it.each([
    { width: 0, height: 800 },
    { width: 1000, height: 0 },
  ])('handles a $width x $height page', ({ width, height }) => {
    const crop = {
      corners: [
        { x: 0.1, y: 0.1 },
        { x: 0.9, y: 0.1 },
        { x: 0.9, y: 0.9 },
        { x: 0.1, y: 0.9 },
      ],
    };
    expect(getPageCropBounds(crop, width, height)).toBeDefined();
  });
});
