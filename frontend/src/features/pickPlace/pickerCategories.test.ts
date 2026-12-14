import { describe, expect, it } from 'vitest';
import { reviewedAssetClassification } from './catalogueClassification';
import { CALGARY_GROUPS, classifyCalgaryAsset, tacClassForGroup } from '@/features/calgaryCatalogue/guide';
import { CLASSROOM_CHOICES } from './canonicalCatalogue';
import { PICKER_CATEGORIES, availablePickerCategories, pickerCategory } from './pickerCategories';

describe('student picker categories', () => {
  it('assigns each exact model to one visible category in its own section', () => {
    for (const choice of CLASSROOM_CHOICES) {
      const id=pickerCategory(choice);
      expect(CALGARY_GROUPS.filter(group => group.domain === choice.domain && group.id === choice.option.calgaryGuide?.groupId)).toHaveLength(1);
      expect(PICKER_CATEGORIES.filter(c=>c.id===id && c.domain===choice.domain)).toHaveLength(1);
      expect(availablePickerCategories(choice.domain,CLASSROOM_CHOICES).some(c=>c.id===id)).toBe(true);
    }
    expect(availablePickerCategories('building',[])).toEqual([]);
  });
  it.each([
    ['infill_duplex','low-density'], ['clapboard_north_end','low-density'],
    ['med_villa_tuscan','low-density'], ['nordic_timber_mass_timber','apartments'],
    ['glass_tower_blue_reflective','workplaces'], ['art_deco_cream_terracotta','workplaces'], ['contemporary_townhouse_timber_screen','townhomes'], ['vancouverism_classic','towers'],
    ['deco_theater_movie_palace','civic'], ['student_pickleball_garden_v1','play-sport'],
    ['student_stone_labyrinth_garden_v1','gardens'], ['wetland_rain_garden_v0','nature-trails'],
    ['student_grass_tram_avenue_v1','special-roads'], ['student_london_cobbled_mews_v1','local-roads'],
    ['student_barcelona_shaded_promenade_v1','special-roads'],
    ['student_elevated_garden_rail_v1','special-roads'],
    ['skytrain_elevated_corridor_v0','special-roads'],
    ['elevated_rail_transit_corridor_v0','special-roads'],
    ['museum_earth_sheltered','civic'], ['machiya_cafe_gallery','workplaces'],
    ['cast_iron_italianate','apartments'], ['rndsqr_midrise_terraced_garden','apartments'],
    ['rec_centre_timber_hall','civic'], ['beltline_brick_modern','mixed-use'],
    ['basketball_court_v1','play-sport'], ['brt_bus_rapid_transit_corridor_v0','special-roads'],
    ['landmark_signature_bridge_v2','special-roads'],
  ])('places %s in %s without changing its binding', (variant,category) => {
    const choice=CLASSROOM_CHOICES.find(c=>c.placements[0]?.model.variantId===variant)!;
    const original=JSON.stringify(choice);
    expect(pickerCategory(choice)).toBe(category);
    const asset = choice.placements[0];
    expect(PICKER_CATEGORIES.find(row => row.id === category)?.groups).toContain(asset.calgaryGuide.groupId);
    expect(choice.option.calgaryGuide).toEqual(asset.calgaryGuide);
    expect(JSON.stringify(choice)).toBe(original);
  });
});

it('classifies streets by TAC class, with freeways separate from arterials', () => {
  expect(classifyCalgaryAsset('street_pathway', { id: 'highway_freeway' }).groupId).toBe('freeway');
  expect(classifyCalgaryAsset('street_pathway', { id: 'calgary_skeletal' }).groupId).toBe('freeway');
  expect(tacClassForGroup('freeway')).toBe('freeways');
  expect(tacClassForGroup('alley')).toBe('local_roads');
  expect(tacClassForGroup('bridges')).toBe('special_roads');
  expect(tacClassForGroup('intersection')).toBe('street_elements');
  // Every street group belongs to exactly one TAC class and one picker category.
  for (const group of CALGARY_GROUPS.filter(g => g.domain === 'street_pathway')) {
    expect(tacClassForGroup(group.id), group.id).toBeDefined();
    expect(PICKER_CATEGORIES.filter(c => c.domain === 'street_pathway' && c.groups.includes(group.id)), group.id).toHaveLength(1);
  }
});

it('height alone never turns a non-residential building into a residential tower', () => {
  const office = CLASSROOM_CHOICES.find(c => c.placements[0]?.model.variantId === 'glass_tower_blue_reflective')!.placements[0];
  for (const groupId of ['offices', 'hotels', 'civic', 'mixed', 'shops']) {
    const candidate = { ...office, model: { ...office.model, variantId: 'future-reviewed-model' }, calgaryGuide: { ...office.calgaryGuide, groupId }, properties: { ...office.properties, floors: 30 } };
    expect(reviewedAssetClassification(candidate).calgaryGuide.groupId).toBe(groupId);
  }
});
describe('building labels use Land Use Bylaw terms (D2)', () => {
  it('never names a building category or group by tenure or "Towers"', () => {
    const labels = [...PICKER_CATEGORIES.filter(c => c.domain === 'building').map(c => c.label),
      ...CALGARY_GROUPS.filter(group => group.domain === 'building').map(group => group.label)];
    for (const label of labels) expect(label).not.toMatch(/apartment|towers?\b|parkade/i);
    expect(PICKER_CATEGORIES.filter(c => c.domain === 'building').map(c => c.id))
      .toEqual(['low-density', 'townhomes', 'apartments', 'mixed-use', 'towers', 'workplaces', 'civic', 'industry', 'parkades']);
  });
});
