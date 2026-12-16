import { describe, expect, it } from 'vitest';
import { cubeLutToColorMatrix } from './rendering';

describe('cube LUT preview matrix', () => {
  it('creates an identity color matrix for an identity 2x2x2 LUT', () => {
    expect(cubeLutToColorMatrix({
      size: 2,
      values: [
        0, 0, 0,
        1, 0, 0,
        0, 1, 0,
        1, 1, 0,
        0, 0, 1,
        1, 0, 1,
        0, 1, 1,
        1, 1, 1,
      ],
    })).toEqual([
      1, 0, 0, 0, 0,
      0, 1, 0, 0, 0,
      0, 0, 1, 0, 0,
      0, 0, 0, 0, 1,
    ]);
  });
});
