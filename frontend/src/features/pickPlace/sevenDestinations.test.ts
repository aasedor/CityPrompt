import { afterEach, expect, it, vi } from 'vitest';
import trial from '@/data/civicTrial.json';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it('recalls all seven exact civic and market placements without a private library', async () => {
  vi.stubEnv('VITE_CIVIC_DESTINATIONS', '1');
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

it('keeps all seven unavailable in production even with the trial flag', async () => {
  vi.stubEnv('DEV', false);
  vi.stubEnv('VITE_CIVIC_DESTINATIONS', '1');
  vi.resetModules();
  const { CIVIC_DESTINATION_ASSETS } = await import('./civicDestinations');
  expect(CIVIC_DESTINATION_ASSETS).toEqual([]);
});

it('reopens the original market and lagoon without silently upgrading their models or rides', async () => {
  vi.stubEnv('VITE_CIVIC_DESTINATIONS', '1');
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
