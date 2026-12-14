import { afterEach, describe, expect, it, vi } from 'vitest';
import { CTP_CLASS_FIELD, fetchStreetTypes, STREET_TYPE_GROUPS, STREET_TYPE_QUERY_FIELDS, streetTypeGroup, streetTypesLayer } from './streetTypes';
import type { StreetBounds } from './streetNames';

const bounds: StreetBounds = [-114.08, 51.035, -114.06, 51.045];
const line = (ctp: string | null, built = 'BUILT', coordinates = [[-114.09, 51.04], [-114.05, 51.04]]) =>
  ({ type: 'Feature', properties: { FULL_NAME: '12 AV SW', CTP_CLASS: ctp, ONE_WAY: 'Y', BUILT_STATUS: built }, geometry: { type: 'LineString', coordinates } });

afterEach(() => vi.unstubAllGlobals());

describe('street types (S3)', () => {
  it.each([
    ['Skeletal Road', 'Skeletal Road'], ['Urban Boulevard', 'Arterial'], ['Local Arterial', 'Arterial'], ['Neighbourhood Boulevard', 'Collector'],
    ['Activity Center Street', 'Activity Centre Street'], ['Residential Street', 'Residential Street'], ['Lanes (Alleys)', 'Lanes'],
    ['PedestrianBridge', 'Other or not classified'], ['Historic Road Allowance', 'Other or not classified'], ['', 'Other or not classified'], [null, 'Other or not classified'],
  ])('groups %s as %s', (ctp, group) => expect(streetTypeGroup(ctp).label).toBe(group));

  it('uses distinct legend colours', () => {
    expect(new Set(STREET_TYPE_GROUPS.map(group => group.color)).size).toBe(STREET_TYPE_GROUPS.length);
  });

  it('keeps built streets, clips them to the area and keeps the exact City class', () => {
    const layer = streetTypesLayer([line('Arterial Street'), line(null), line('Collector', 'PROPOSED')], bounds, '2026-12-08');
    expect(layer.feature_count).toBe(2);
    const [arterial, blank] = layer.feature_collection.features;
    expect(arterial.properties[CTP_CLASS_FIELD]).toBe('Arterial Street');
    expect(arterial.properties['What this class means']).toMatch(/major destinations/);
    expect(blank.properties[CTP_CLASS_FIELD]).toBe('Not classified in the City data');
    const coords = (arterial.geometry as { coordinates: number[][][] }).coordinates.flat();
    expect(Math.min(...coords.map(c => c[0]))).toBeCloseTo(-114.08, 6);
    expect(Math.max(...coords.map(c => c[0]))).toBeCloseTo(-114.06, 6);
  });

  it('asks the City service for class, one-way and name fields, built streets only', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify({ type: 'FeatureCollection', features: [line('Parkway')] })));
    vi.stubGlobal('fetch', fetchMock);
    const layer = await fetchStreetTypes(bounds);
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.pathname).toContain('/Street_Centreline/FeatureServer/0/query');
    expect(url.searchParams.get('outFields')).toBe(STREET_TYPE_QUERY_FIELDS);
    expect(url.searchParams.get('where')).toBe("BUILT_STATUS = 'BUILT'");
    expect(layer.feature_collection.features[0].properties[CTP_CLASS_FIELD]).toBe('Parkway');
  });
});
