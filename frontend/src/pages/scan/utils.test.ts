import { describe, expect, it } from 'vitest';

import { getPageCropBounds } from './utils';

describe('scan crop utilities', () => {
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
