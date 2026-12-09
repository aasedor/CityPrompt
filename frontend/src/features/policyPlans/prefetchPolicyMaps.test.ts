import { expect, it, vi } from 'vitest';
import { prefetchPolicyMaps } from './useCityPolicyMaps';
import { CITY_PLAN_ASSETS, CITY_PLAN_MAPS } from './citywidePlans';
import { transportNetworkForMap } from './transportVectors';

it('starts each overview alongside its map index, skips vectors and continues after a failed request (S9)', async () => {
  const warmImage = vi.fn(async () => {});
  const raster = CITY_PLAN_MAPS.filter(map => !transportNetworkForMap(map.id));
  const loaded: string[] = [];
  let resolveFirst!: () => void;
  const firstIndex = new Promise<void>(resolve => { resolveFirst = resolve; });
  const prefetch = prefetchPolicyMaps(async id => {
    loaded.push(id);
    if (id === raster[0].id) { await firstIndex; throw new Error('offline'); }
    return { id, overview: 'overview.webp', tiles: [], gridSize: 4, bounds: [0, 0, 0, 0], accuracy: '' };
  }, warmImage);
  expect(warmImage).toHaveBeenCalledWith(`${CITY_PLAN_ASSETS}/${raster[0].id}/overview.webp`);
  expect(loaded).toEqual([raster[0].id]);
  resolveFirst();
  await prefetch;
  expect(loaded.sort()).toEqual(raster.map(map => map.id).sort());
  expect(warmImage).toHaveBeenCalledTimes(raster.length);
  expect(warmImage).toHaveBeenCalledWith(`${CITY_PLAN_ASSETS}/${raster[1].id}/overview.webp`);
});
