import { describe, expect, it } from 'vitest';
import type { ReferenceLayer } from '@/features/referenceLayers/api';
import { COMMUNITY_AREA_FIELD, COMMUNITY_DENSITY_FIELD, communitySummaries, polygonAreaKm2, withCommunityDensity } from './communityProfile';

// 2 km × 1.5 km rectangle at Calgary's latitude.
const lat = 51.04, dLat = 1.5 / 111.32, dLng = 2 / (111.32 * Math.cos(lat * Math.PI / 180));
const ring: [number, number][] = [[-114.1, lat], [-114.1 + dLng, lat], [-114.1 + dLng, lat + dLat], [-114.1, lat + dLat], [-114.1, lat]];

describe('community density', () => {
  it('measures polygon area in km² and subtracts holes', () => {
    expect(polygonAreaKm2({ type: 'Polygon', coordinates: [ring] })).toBeCloseTo(3, 1);
    const hole = ring.map(([x, y]): [number, number] => [x + dLng / 4, y + dLat / 4]).map(([x, y], i): [number, number] => i % 4 === 1 || i % 4 === 2 ? [x - dLng / 2, y] : [x, y]);
    const withHole = polygonAreaKm2({ type: 'Polygon', coordinates: [ring, hole] })!;
    expect(withHole).toBeLessThan(3);
    expect(polygonAreaKm2({ type: 'Point', coordinates: [-114, 51] })).toBeNull();
  });

  it('computes density from the whole community polygon and the census population', () => {
    const result = withCommunityDensity({ 'Population in private households': '6000', name: 'Example' }, { type: 'Polygon', coordinates: [ring] });
    expect(result[COMMUNITY_AREA_FIELD]).toBeCloseTo(3, 1);
    expect(result[COMMUNITY_DENSITY_FIELD]).toBeGreaterThan(1990);
    expect(result[COMMUNITY_DENSITY_FIELD]).toBeLessThan(2010);
  });

  it('summarises each community once with age shares', () => {
    const feature = (name: string, population: string) => ({ type: 'Feature' as const, id: name, geometry: { type: 'Polygon' as const, coordinates: [ring] },
      properties: { Community: name, 'Population in private households': population, 'Age 0–14': '100', 'Age 15–64': '700', 'Age 65–84': '180', 'Age 85+': '20',
        [COMMUNITY_AREA_FIELD]: 3, [COMMUNITY_DENSITY_FIELD]: 333 } });
    const layer = { feature_collection: { type: 'FeatureCollection', features: [feature('Small', '1000'), feature('Large', '9000'), feature('Large', '9000')] } } as unknown as ReferenceLayer;
    const summaries = communitySummaries(layer);
    expect(summaries.map(item => item.name)).toEqual(['Large', 'Small']);
    expect(summaries[0].ages.map(age => age.percent)).toEqual([10, 70, 18, 2]);
    expect(summaries[0].density).toBe(333);
  });
});
