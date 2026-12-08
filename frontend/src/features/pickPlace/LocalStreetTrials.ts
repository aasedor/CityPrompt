import { CLASSROOM_CHOICES, type CanonicalChoice } from './canonicalCatalogue';
import catalogue from '@/data/streetPathArchetypes.json';
import { catalogueTreatment } from '@/components/viewer/globe/catalogueJunctionPolicy';
import { additionalStreet, LEGACY_SECTION_STREET_ASSETS, STREET_ASSETS } from './assetRegistry';
import { classifyCalgaryAsset } from '@/features/calgaryCatalogue/guide';

const routes = new Map([...LEGACY_SECTION_STREET_ASSETS, ...STREET_ASSETS].map(asset => [asset.model.variantId, asset]));
for (const row of catalogue.archetypes.filter(row => catalogueTreatment(row) === 'at grade')) {
  const base = additionalStreet(row.id, row.title, row.title, classifyCalgaryAsset('street_pathway', { id: row.id }));
  for (const variant of row.variants) {
    if (routes.has(variant.id)) continue;
    routes.set(variant.id, {
      ...base, id: variant.id, label: row.title + ' · ' + variant.label,
      sectionWidth: row.typicalWidth_m, thumbnail: variant.thumbnailUrl, description: variant.description,
      model: { ...base.model, variantId: variant.id },
      properties: { ...base.properties, width: row.typicalWidth_m, road_selected_variant_id: variant.id, pick_place_street_section: variant.id },
    });
  }
}
export const localStreetTrials = [...routes.values()].sort((a,b) => a.label.localeCompare(b.label));


const listedRoutes = new Set(CLASSROOM_CHOICES.flatMap(choice =>
  choice.placements.filter(asset => asset.kind === 'street').map(asset => asset.model.variantId)
));

export const localStreetChoices: CanonicalChoice[] = [
  ...CLASSROOM_CHOICES,
  ...localStreetTrials.filter(asset => !listedRoutes.has(asset.model.variantId)).map(asset => ({
    id: 'draw-route:' + asset.model.variantId,
    domain: 'street_pathway' as const,
    placements: [asset],
    option: {
      id: String(asset.properties.road_archetype_id), label: asset.label, description: asset.description,
      photoUrl: asset.thumbnail, calgaryGuide: asset.calgaryGuide, propertyPresets: asset.properties,
      variants: [{ id: asset.model.variantId, label: asset.label, thumbnailUrl: asset.thumbnail }],
    },
  })),
];
