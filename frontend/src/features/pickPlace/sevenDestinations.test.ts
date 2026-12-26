import { afterEach, expect, it, vi } from 'vitest';
import trial from '@/data/civicTrial.json';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it('recalls all seven exact civic and market placements without a private library', async () => {
  vi.resetModules();
  const { filterCanonicalChoices } = await import('./canonicalCatalogue');
  const { catalogueStyleIds } = await import('./catalogueFacets');
  const { placeAsset, placementProperties, assetForZone } = await import('./catalogue');
  const { nativeBuildingUrl } = await import('./nativeBuildingContract');
  const { CIVIC_DESTINATION_ASSETS, civicDestinationForZone } = await import('./civicDestinations');
  expect(CIVIC_DESTINATION_ASSETS).toHaveLength(7);
  for (const model of trial) {
    const group = model.variant.startsWith('civic_market_') ? 'shops' : 'civic';
    const choices = filterCanonicalChoices('building', model.title, group);
    expect(choices.flatMap(c => c.placements.map(p => p.id)), model.title).toContain(model.id);
    const choice = choices.find(c => c.placements.some(p => p.id === model.id))!;
    expect(catalogueStyleIds(choice)).toEqual(model.styleIds);
    const asset = placeAsset(model.id);
    expect(asset.thumbnail).toBe(model.thumbnail);
    expect(asset.nativeDimensions).toEqual(model.dimensionsM);
    expect(asset.preparedLevelOnly).toBe(true);
    expect(asset.reshapeMode).toBe('fixed_native');
    const properties = JSON.parse(JSON.stringify(placementProperties(asset)));
    expect(assetForZone({ properties })?.id).toBe(model.id);
    expect(nativeBuildingUrl({ properties })).toBe(model.lodUrls['0']);
    expect(civicDestinationForZone({ properties })?.revision).toBe(model.revision);
    properties.development_selected_variant_id = 'unrelated';
    expect(civicDestinationForZone({ properties })).toBeUndefined();
    expect(nativeBuildingUrl({ properties })).toBeUndefined();
  }
});

it('ships exactly the approved destinations and their walking data in production', async () => {
  vi.stubEnv('DEV', false);
  vi.resetModules();
  const { CIVIC_DESTINATION_ASSETS } = await import('./civicDestinations');
  const { civicSlideRoutes } = await import('./civicSlides');
  const { civicGroundProfile } = await import('./civicGround');
  expect(CIVIC_DESTINATION_ASSETS.map(asset => asset.label)).toEqual([
    'Cloudline Aquatic Centre', 'Bow Lantern Market', 'Junction Court Market',
    'Rail Yards Exchange', 'Lantern Lagoon', 'Station Springs Hotel & Waterpark', 'Winterlight Cove',
  ]);
  for (const row of trial) {
    if (row.modules.length) expect(civicGroundProfile(row.id, row.revision)).toBeDefined();
    expect(civicSlideRoutes(row.id, row.revision)).toHaveLength(row.variant.startsWith('civic_waterpark_') ? 7 : 0);
  }
});

it('reopens the original market and lagoon without silently upgrading their models or rides', async () => {
  vi.resetModules();
  const { default: history } = await import('@/data/civicTrialHistory.json');
  const { civicDestinationForZone } = await import('./civicDestinations');
  const { civicSlideRoutes } = await import('./civicSlides');
  const { nativeBuildingUrl } = await import('./nativeBuildingContract');
  expect(history).toHaveLength(2);
  for (const old of history) {
    const zone = { properties: {
      pick_place_asset: old.id, pick_place_model_revision: old.revision,
      development_selected_variant_id: old.variant,
    } };
    expect(trial.find(row => row.id === old.id)?.revision).not.toBe(old.revision);
    expect(civicDestinationForZone(zone)?.structureUrl).toBe(old.structureUrl);
    expect(nativeBuildingUrl(zone)).toBe(old.lodUrls['0']);
    expect(civicSlideRoutes(old.id, old.revision)).toHaveLength(old.title === 'Lantern Lagoon' ? 7 : 0);
  }
});

it('honours saved layer edits and pins capture detail for every layered destination', async () => {
  const { civicDestinationForZone } = await import('./civicDestinations');
  const { civicViewForDistance } = await import('@/components/viewer/globe/civicDestinationView');
  for (const row of trial.filter(item => item.modules.length)) {
    const properties = {
      pick_place_asset: row.id, pick_place_model_revision: row.revision,
      development_selected_variant_id: row.variant,
      civic_destination_layers: { interior: false, planting: false },
    };
    const zone = JSON.parse(JSON.stringify({ properties }));
    const model = civicDestinationForZone(zone)!;
    const partial = civicViewForDistance(model, zone, 5000, true);
    expect(partial.url).toBe(row.structureUrl);
    expect(partial.modules.map(module => module.id)).toEqual(['public-realm']);
    zone.properties.civic_destination_layers = {};
    expect(civicViewForDistance(model, zone, 5000).modules).toEqual([]);
    const full = civicViewForDistance(model, zone, 5000, true);
    expect(full.url).toBe(row.lodUrls['0']);
    expect(full.modules).toEqual(row.modules);
  }
});
