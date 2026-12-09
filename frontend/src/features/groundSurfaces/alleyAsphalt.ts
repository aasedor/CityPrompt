import { MANUAL_STREET_ASSETS } from '@/features/pickPlace/assetRegistry';
import { resolvePilotStreetSectionProfile } from '@/components/viewer/globe/streetSectionProfiles';
import { createStreetSurfaceMaterialResources, resolveStreetBandMaterial } from '@/components/viewer/globe/streetSurfaceMaterials';

export function createAlleyAsphalt() {
  const alley = MANUAL_STREET_ASSETS.find(asset => asset.properties.road_archetype_id === 'calgary_alley');
  const profile = alley && resolvePilotStreetSectionProfile({ properties: alley.properties });
  const band = profile?.bands.find(item => item.kind === 'motor');
  if (!profile || !band) return createStreetSurfaceMaterialResources('asphalt');
  const recipe = resolveStreetBandMaterial(profile, band);
  return createStreetSurfaceMaterialResources(recipe.kind, recipe.options);
}
