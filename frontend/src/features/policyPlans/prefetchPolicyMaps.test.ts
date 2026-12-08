import { afterEach, expect, it, vi } from 'vitest';
import { prefetchPolicyMaps } from './useCityPolicyMaps';
import { CITY_PLAN_ASSETS, CITY_PLAN_MAPS } from './citywidePlans';
import { transportNetworkForMap } from './transportVectors';

afterEach(() => vi.unstubAllGlobals());

it('warms map.json and each raster overview, skips vector maps and survives failures (S9)', async () => {
  const fetchMock = vi.fn(async () => new Response(''));
  vi.stubGlobal('fetch', fetchMock);
  const raster = CITY_PLAN_MAPS.filter(map => !transportNetworkForMap(map.id));
  const loaded: string[] = [];
  await prefetchPolicyMaps(async id => {
    loaded.push(id);
    if (id === raster[0].id) throw new Error('offline');
    return { id, overview: 'overview.webp', tiles: [], gridSize: 4, bounds: [0, 0, 0, 0], accuracy: '' };
  });
  expect(loaded.sort()).toEqual(raster.map(map => map.id).sort());
  expect(fetchMock).toHaveBeenCalledTimes(raster.length - 1);
  expect(fetchMock).toHaveBeenCalledWith(`${CITY_PLAN_ASSETS}/${raster[1].id}/overview.webp`);
});
