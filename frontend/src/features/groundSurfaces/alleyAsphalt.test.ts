import { expect, it } from 'vitest';
import { MANUAL_STREET_ASSETS } from '@/features/pickPlace/assetRegistry';
import { resolvePilotStreetSectionProfile } from '@/components/viewer/globe/streetSectionProfiles';
import { createStreetSurfaceMaterialResources, resolveStreetBandMaterial } from '@/components/viewer/globe/streetSurfaceMaterials';
import { createAlleyAsphalt } from './alleyAsphalt';

it('shares Calgary Alley’s metric asphalt texture, tint and roughness', () => {
  const alley = MANUAL_STREET_ASSETS.find(asset => asset.properties.road_archetype_id === 'calgary_alley')!;
  const profile = resolvePilotStreetSectionProfile({ properties: alley.properties })!;
  const recipe = resolveStreetBandMaterial(profile, profile.bands.find(band => band.kind === 'motor')!);
  const road = createStreetSurfaceMaterialResources(recipe.kind, recipe.options);
  const ground = createAlleyAsphalt();
  try {
    expect(ground.albedo.name).toBe(road.albedo.name);
    expect(ground.albedo.image.data).toEqual(road.albedo.image.data);
    expect(ground.albedo.repeat.toArray()).toEqual(road.albedo.repeat.toArray());
    expect(ground.material.color).toEqual(road.material.color);
    expect(ground.material.roughness).toBe(road.material.roughness);
  } finally { ground.dispose(); road.dispose(); }
});
