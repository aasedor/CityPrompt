import { describe, expect, it } from 'vitest';
import type { SiteZone } from '@/types';
import { canRemoveCorners, removeCorner } from './boundaryEdit';

const square = [[0, 0], [1, 0], [1, 1], [0, 1]];

describe('removing a site boundary corner (S11)', () => {
  it('removes the chosen corner and keeps at least three', () => {
    expect(removeCorner(square, 1)).toEqual([[0, 0], [1, 1], [0, 1]]);
    expect(removeCorner([[0, 0], [1, 0], [1, 1]], 0)).toBeNull();
    expect(removeCorner(square, 7)).toBeNull();
  });

  it('keeps a closed ring closed', () => {
    expect(removeCorner([...square, [0, 0]], 0)).toEqual([[1, 0], [1, 1], [0, 1], [1, 0]]);
  });

  it('offers removal for site boundaries and ground surfaces with more than three corners only', () => {
    const zone = (zone_type: SiteZone['zone_type'], coordinates = square) => ({ zone_type, coordinates }) as SiteZone;
    expect(canRemoveCorners(zone('site_boundary'))).toBe(true);
    expect(canRemoveCorners(zone('development_area'))).toBe(true);
    expect(canRemoveCorners(zone('building'))).toBe(false);
    expect(canRemoveCorners(zone('site_boundary', [[0, 0], [1, 0], [1, 1], [0, 0]]))).toBe(false);
  });
});
