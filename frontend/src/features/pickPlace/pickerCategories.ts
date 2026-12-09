import type { CatalogueDomain } from '@/features/calgaryCatalogue/guide';
import type { CanonicalChoice } from './canonicalCatalogue';

/** Student browsing groups only: these never change geometry or district metadata. */
export const PICKER_CATEGORIES = [
  { id: 'low-density', domain: 'building', label: 'Single Detached & Semi-detached Dwellings', groups: ['detached', 'two_home'] },
  { id: 'townhomes', domain: 'building', label: 'Rowhouse Buildings & Townhouses', groups: ['ground_housing'] },
  { id: 'apartments', domain: 'building', label: 'Multi-Residential Development', groups: ['apartments'] },
  { id: 'mixed-use', domain: 'building', label: 'Mixed Use', groups: ['mixed'] },
  { id: 'towers', domain: 'building', label: 'Multi-Residential Development: High-Rise', groups: ['towers'] },
  { id: 'workplaces', domain: 'building', label: 'Retail, Office & Hotel', groups: ['shops', 'offices', 'hotels'] },
  { id: 'civic', domain: 'building', label: 'Civic, Education & Recreation', groups: ['civic'] },
  { id: 'industry', domain: 'building', label: 'Industrial, Utilities & Transit', groups: ['industry', 'indoor_food', 'infrastructure', 'building_other'] },
  { id: 'parkades', domain: 'building', label: 'Parking Structures', groups: ['parkades'] },
  { id: 'gardens', domain: 'park_plaza', label: 'Gardens', groups: ['gardens'] },
  { id: 'play-sport', domain: 'park_plaza', label: 'Play & sport', groups: ['play_sport'] },
  { id: 'community-parks', domain: 'park_plaza', label: 'Community parks', groups: ['small_park', 'neighbourhood', 'regional', 'space_other'] },
  { id: 'nature-trails', domain: 'park_plaza', label: 'Nature & trails', groups: ['nature', 'linear'] },
  { id: 'plazas-water', domain: 'park_plaza', label: 'Plazas & water', groups: ['plazas', 'water'] },
  { id: 'street-manual', domain: 'street_pathway', label: 'Calgary Street Manual (draft)', groups: [] },
  // Streets follow the Transportation Association of Canada classes (see TAC_CLASSES).
  { id: 'freeways', domain: 'street_pathway', label: 'Freeways', groups: ['freeway'] },
  { id: 'arterials', domain: 'street_pathway', label: 'Arterials', groups: ['arterial'] },
  { id: 'collectors', domain: 'street_pathway', label: 'Collectors', groups: ['collector'] },
  { id: 'local-roads', domain: 'street_pathway', label: 'Local Roads', groups: ['local', 'alley'] },
  { id: 'special-roads', domain: 'street_pathway', label: 'Special Roads', groups: ['transit', 'active', 'bridges', 'street_other'] },
  { id: 'street-elements', domain: 'street_pathway', label: 'Intersections & street elements', groups: ['intersection', 'calming'] },
] satisfies { id: string; domain: CatalogueDomain; label: string; groups: string[] }[];

export function pickerCategory(choice: CanonicalChoice): string {
  const asset = choice.placements[0];
  if (asset?.model.method === 'manual_metric_section_v1') return 'street-manual';
  const guideGroup = asset?.calgaryGuide.groupId ?? choice.option.calgaryGuide?.groupId ?? '';
  return PICKER_CATEGORIES.find(category => category.domain === choice.domain && category.groups.includes(guideGroup))?.id
    ?? ({ building: 'industry', park_plaza: 'community-parks', street_pathway: 'special-roads' }[choice.domain]);
}

export function availablePickerCategories(domain: CatalogueDomain, choices: CanonicalChoice[]) {
  const available = new Set(choices.filter(choice => choice.domain === domain).map(pickerCategory));
  return PICKER_CATEGORIES.filter(category => category.domain === domain && available.has(category.id));
}
