import { expect, it } from 'vitest';
import { selectionDistrict } from './selectionDistrict';
import type { ZoningLabel } from '@/features/referenceLayers/zoningLabels';

const district: ZoningLabel = { id: 'city', label:'R-CG', anchor:[1,1], polygon:[[[0,0],[5,0],[5,5],[0,5],[0,0]]] };
it('only attributes a district covering the complete outline including edges and holes', () => {
  const square = [[1,1],[4,1],[4,4],[1,4]];
  expect(selectionDistrict(square, [district], [])?.district?.designation).toBe('R-CG');
  expect(selectionDistrict([...square, [-1,2]], [district], [])).toBeUndefined();
  const withHole = { ...district, polygon: [...district.polygon, [[2,2],[3,2],[3,3],[2,3],[2,2]]] } as ZoningLabel;
  expect(selectionDistrict(square, [withHole], [])).toBeUndefined();
});
