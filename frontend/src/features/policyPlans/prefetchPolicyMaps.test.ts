import { expect, it, vi } from 'vitest';
import { prefetchPolicyMaps } from './useCityPolicyMaps';
import { CITY_PLAN_ASSETS, CITY_PLAN_MAPS } from './citywidePlans';
import { transportNetworkForMap } from './transportVectors';

it('warms map.json and each raster overview, skips vector maps and survives failures (S9)', async () => {
  const warmImage = vi.fn(async () => {});
  const raster = CITY_PLAN_MAPS.filter(map => !transportNetworkForMap(map.id));
  const loaded: string[] = [];
  await prefetchPolicyMaps(async id => {
    loaded.push(id);
    if (id === raster[0].id) throw new Error('offline');
    return { id, overview: 'overview.webp', tiles: [], gridSize: 4, bounds: [0, 0, 0, 0], accuracy: '' };
  }, warmImage);
  expect(loaded.sort()).toEqual(raster.map(map => map.id).sort());
  expect(warmImage).toHaveBeenCalledTimes(raster.length - 1);
  expect(warmImage).toHaveBeenCalledWith(`${CITY_PLAN_ASSETS}/${raster[1].id}/overview.webp`);
});
