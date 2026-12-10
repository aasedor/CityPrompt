import { afterEach, expect, it, vi } from 'vitest';

const station = 'civic_destination_station_springs';
const variant = 'civic_waterpark_station_springs';
const current = '8d230f2a33944c5a64126b565e844a9f973d0f363079a49beab3297875846f20';
const previous = 'a56dc05f7bfa040d603edb736ba128da24add15d014c13442ce144faedf1a85a';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it('finds all three fitted trial buildings in the civic group and recalls their exact models', async () => {
  vi.stubEnv('VITE_CIVIC_DESTINATIONS', '1');
  vi.resetModules();
  const { filterCanonicalChoices } = await import('./canonicalCatalogue');
  const { placeAsset, placementProperties } = await import('./catalogue');
  const { nativeBuildingUrl } = await import('./nativeBuildingContract');
  const { isStandaloneNativeBuilding } = await import('./validationNativeBuildingBinding');
  const names = ['Lantern Lagoon', 'Station Springs Hotel & Waterpark', 'Winterlight Cove'];
  for (const query of ['water parks', 'waterpark', 'indoor waterpark']) {
    expect(filterCanonicalChoices('building', query, 'civic').map(choice => choice.option.label).sort()).toEqual(names);
  }
  const placed = placementProperties(placeAsset(station));
  expect(placed.pick_place_model_revision).toBe(current);
  for (const revision of [current, previous]) {
    const zone = { properties: { ...placed, pick_place_model_revision: revision } };
    expect(nativeBuildingUrl(zone)).toBe(`/civic-destinations/station-springs/${revision}/${revision.slice(0, 16)}/lod0.glb`);
    expect(isStandaloneNativeBuilding(zone)).toBe(true);
  }
  expect(nativeBuildingUrl({ properties: { ...placed, pick_place_model_revision: 'unknown' } })).toBeUndefined();
});

it.each([[true, '0'], [false, '1']] as const)('keeps the trial out of discovery with dev=%s and flag=%s', async (dev, flag) => {
  vi.stubEnv('DEV', dev);
  vi.stubEnv('VITE_CIVIC_DESTINATIONS', flag);
  vi.resetModules();
  const { filterCanonicalChoices } = await import('./canonicalCatalogue');
  const { nativeBuildingUrl } = await import('./nativeBuildingContract');
  expect(filterCanonicalChoices('building', 'station springs')).toEqual([]);
  expect(nativeBuildingUrl({ properties: { pick_place_asset: station, development_selected_variant_id: variant,
    pick_place_model_revision: current, validation_native_url: '/saved.glb' } })).toBeUndefined();
});
