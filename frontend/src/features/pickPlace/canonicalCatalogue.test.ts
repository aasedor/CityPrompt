import { describe, expect, it } from 'vitest';
import { CANONICAL_CHOICES, CANONICAL_DOMAINS, UNAVAILABLE_CATALOGUE_ENTRIES, resolveCatalogueRoster, catalogueChoices, canonicalDrawing, filterCanonicalChoices, preferredCatalogueVariant } from './canonicalCatalogue';

import validation from '@/data/validationCatalogue.json';
import expansion from '@/data/classroomExpansion.json';
import { LOCAL_CLAUDE_ASSETS } from './claudeAssetLocalTrial';
import { CIVIC_DESTINATION_ASSETS } from './civicDestinations';
import { CLAUDE_BUILDING_RELEASE_ASSETS } from './claudeBuildingRelease';
import { PUBLIC_REALM_RELEASE_ASSETS } from './publicRealmRelease';
import { CATALOGUE_ASSETS, FLEXIBLE_PARK_ASSETS, MANUAL_STREET_ASSETS, PATHWAY_ASSETS, OCTOBER_BUILDING_ASSETS, COMMUNITY_BUILDING_ASSETS, FINAL_FIVE_BUILDING_ASSETS, CLAUDE_FIVE_TRIAL_ASSETS, PARKADE_BUILDING_ASSETS, PARKADE_TRIAL_ASSETS, COURT_ONLY_SPORT_ASSETS, LOCAL_TOWER_ASSETS, MODULAR_BRIDGE_ASSETS, hasDrawnBridgeReplacement, isPlaceable } from './assetRegistry';

describe('canonical discovery and identity', () => {
  it('finds built mixed-use examples with student search phrases', () => {
    const matches = (query: string) => filterCanonicalChoices('building', query)
      .flatMap(choice => choice.placements.map(asset => asset.id));
    expect(matches('apartments above shops')).toEqual(expect.arrayContaining([
      'clay_parisian_corner_cafe_culture', 'validation_beltline_brick_modern',
    ]));
    expect(matches('apartments above shops')).not.toContain('community_inglewood_corner_merchants');
    expect(matches('stepped-back mid-rise')).toContain('validation_rndsqr_midrise_terraced_garden');
  });
  it('exposes the exact twisting tower as its own editable local choice',()=>{
    const choice=CANONICAL_CHOICES.find(c=>c.placements.some(a=>a.id==='clay_twisting_glass_sky_garden_tower'));
    expect(choice?.option.variants?.map(v=>v.id)).toEqual(['glass_tower_twisted']);
    expect(choice?.placements[0].kind==='object' && choice.placements[0].storeyProgram?.supportedStoreys).toEqual([20,30,40]);
  });
  it('finds a duplex inside an infill parent and opens the matching detailed variant', () => {
    const choice = CANONICAL_CHOICES.find(c => c.option.id === 'calgary_modern_infill_house' && c.placements.some(a => a.model.variantId === 'infill_duplex'))!;
    expect(filterCanonicalChoices('building', '', 'two_home')).toContain(choice);
    expect(preferredCatalogueVariant(choice, '', 'two_home')).toBe('infill_duplex');
    expect(preferredCatalogueVariant(choice, 'side-by-side duplex')).toBe('infill_duplex');
    expect(preferredCatalogueVariant(choice, 'duplex')).toBe('infill_duplex');
    expect(preferredCatalogueVariant(choice)).toBe(choice.placements[0].model.variantId);
  });
  it('discovers exactly the current eligible parents in each domain', () => {
    expect(UNAVAILABLE_CATALOGUE_ENTRIES).toEqual([]);
    const roster = [...validation.entries, ...expansion.entries,
      ...COURT_ONLY_SPORT_ASSETS.filter(isPlaceable).map(asset=>({archetype_id:String(asset.properties.green_space_archetype_id),variant_id:asset.model.variantId}))];
    const remainingLocal = LOCAL_CLAUDE_ASSETS.filter(asset =>
      !CLAUDE_BUILDING_RELEASE_ASSETS.some(release => release.id === asset.id)
      && !PUBLIC_REALM_RELEASE_ASSETS.some(release => release.zoneType === asset.zoneType && release.model.variantId === asset.model.variantId));
    const additionalClay = CLAUDE_BUILDING_RELEASE_ASSETS.filter(asset =>
      !validation.entries.some(entry => entry.placement_id === asset.id));
    // Three court-only cards join existing sport choices; volleyball has no other native layout.
    expect(CANONICAL_CHOICES).toHaveLength(roster.length + CIVIC_DESTINATION_ASSETS.length + CLAUDE_FIVE_TRIAL_ASSETS.length + PARKADE_BUILDING_ASSETS.length + PARKADE_TRIAL_ASSETS.length + OCTOBER_BUILDING_ASSETS.length + COMMUNITY_BUILDING_ASSETS.length + FINAL_FIVE_BUILDING_ASSETS.length + MANUAL_STREET_ASSETS.length + FLEXIBLE_PARK_ASSETS.length + PATHWAY_ASSETS.length + remainingLocal.length + additionalClay.length + PUBLIC_REALM_RELEASE_ASSETS.length + LOCAL_TOWER_ASSETS.length + MODULAR_BRIDGE_ASSETS.length - PUBLIC_REALM_RELEASE_ASSETS.filter(hasDrawnBridgeReplacement).length - 3);
    for (const entry of roster) {
      const choice = CANONICAL_CHOICES.find(c => c.placements.some(asset => asset.properties.green_space_archetype_id === entry.archetype_id && asset.model.variantId === entry.variant_id)
        || c.option.id === entry.archetype_id && c.placements[0]?.model.variantId === entry.variant_id);
      expect(choice, entry.variant_id).toBeDefined();
      expect(choice!.option.variants?.map(v => v.id)).toContain(entry.variant_id);
      if (!choice!.groupedVariants) expect(choice!.option.variants).toHaveLength(1);
    }
    for (const choice of CANONICAL_CHOICES) for (const asset of choice.placements) {
      expect(CATALOGUE_ASSETS).toContain(asset);
    }
  });
  it('accepts renamed native placements but never substitutes another variant for a stale ID', () => {
    const entry = validation.entries.find(row => row.variant_id === 'student_main_street_v1')!;
    const asset = CATALOGUE_ASSETS.find(item => item.model.variantId === entry.variant_id)!;
    const wrongVariant = { ...asset, id: entry.placement_id, model: { ...asset.model, variantId: 'other-variant' } };
    const renamed = { ...asset, id: 'native:renamed-road' };
    expect(resolveCatalogueRoster([entry], [wrongVariant]).unavailable).toEqual([entry]);
    expect(resolveCatalogueRoster([entry], [wrongVariant, renamed]).choices[0].placements).toEqual([renamed]);
    const exact = { ...asset, id: entry.placement_id };
    expect(resolveCatalogueRoster([entry], [renamed, exact]).choices[0].placements).toEqual([exact]);
  });
  it('excludes unready assets, wrong parents, wrong domains and unsupported roster domains', () => {
    const entry = validation.entries.find(row => row.variant_id === 'student_main_street_v1')!;
    const asset = CATALOGUE_ASSETS.find(item => item.model.variantId === entry.variant_id)!;
    expect(resolveCatalogueRoster([entry], [{ ...asset, readiness: 'retired' }]).choices).toEqual([]);
    expect(resolveCatalogueRoster([entry], [{ ...asset, properties: { ...asset.properties, road_archetype_id: 'other' } }]).choices).toEqual([]);
    expect(resolveCatalogueRoster([{ ...entry, domain: 'building' }], [asset]).choices).toEqual([]);
    expect(resolveCatalogueRoster([{ ...entry, domain: 'unknown' }], [asset]).choices).toEqual([]);
  });
  it('rejects duplicate parents and malformed entries before browsing', () => {
    const option = CANONICAL_DOMAINS.building[0];
    expect(() => catalogueChoices({ ...CANONICAL_DOMAINS, building: [option, option] })).toThrow(/Duplicate/);
    expect(() => catalogueChoices({ ...CANONICAL_DOMAINS, building: [{ ...option, photoUrl: '' }] })).toThrow(/Incomplete/);
    const variant = option.variants![0];
    expect(() => catalogueChoices({ ...CANONICAL_DOMAINS, building: [{ ...option, variants: [variant, variant] }] })).toThrow(/Invalid canonical variants/);
  });
  it('searches names, variants and categories without losing domain boundaries', () => {
    const choice = CANONICAL_CHOICES.find(c => c.domain === 'building' && c.option.id === 'calgary_modern_infill_house')!;
    expect(filterCanonicalChoices('building', 'infill', choice.option.calgaryGuide!.groupId)).toContain(choice);
    expect(filterCanonicalChoices('park_plaza', 'infill')).not.toContain(choice);
    expect(filterCanonicalChoices('building', 'impossible-zzzzzz')).toEqual([]);
  });
  it('finds the splash plaza using water-play terms within the outdoor recreation group', () => {
    for (const query of ['water park', 'water parks', 'waterpark', 'waterparks', 'spray park', 'spray parks', 'splash pads', 'water play']) {
      expect(filterCanonicalChoices('park_plaza', query, 'play_sport').map(c => c.option.label), query)
        .toContain('Urban Splash-Play Plaza');
    }
    expect(filterCanonicalChoices('park_plaza', 'water parks').map(c => c.option.label))
      .toEqual(['Urban Splash-Play Plaza']);
  });

  it('finds the swimming hall using common pool names inside the civic group', () => {
    for (const query of ['swimming pools', 'aquatic centers', 'aquatic centres']) {
      expect(filterCanonicalChoices('building', query, 'civic').map(c => c.option.label), query)
        .toContain('Living-Roof Aquatic Centre');
    }
  });

  it('finds individual schools and only their documented programmes within civic buildings', () => {
    const schools = (query: string) => filterCanonicalChoices('building', query, 'civic')
      .flatMap(choice => choice.placements.map(asset => asset.id)).sort();
    const primary = 'claude_trial_courtyard_primary_school';
    const art = 'clay_biophilic_mass_timber_campus';
    const brick = 'clay_ecole_republicaine_provincial_brick';
    for (const query of ['school', 'schools']) expect(schools(query)).toEqual([primary, art, brick].sort());
    for (const query of ['primary school', 'elementary schools']) expect(schools(query)).toEqual([primary]);
    expect(schools('art school')).toEqual([art]);
    expect(schools('high school')).toEqual([]);
    expect(schools('middle schools')).toEqual([]);
    expect(schools('')).toContain('showcase_aquatic');
  });

  it('keeps the exact selected variant and parent contract through drawing', () => {
    for (const domain of ['building', 'park_plaza', 'street_pathway'] as const) {
      const choice = CANONICAL_CHOICES.find(c => c.domain === domain && c.placements.length && c.option.variants?.length)!;
      const variant = choice.option.variants![0];
      const { properties } = canonicalDrawing({ choice, variant });
      const prefix = domain === 'building' ? 'development' : domain === 'park_plaza' ? 'green_space' : 'road';
      expect(properties[`${prefix}_subcategory`]).toBe(choice.option.id);
      expect(properties[`${prefix}_selected_variant_id`]).toBe(variant.id);
      expect(properties.pick_place_automatic_3d).toBe(true);
      expect(properties.pick_place_asset).toBeUndefined();
      expect(properties.native_home_plot).not.toBe(true);
      if (domain === 'building') expect(properties.height).toBe(Number(properties.floors) * Number(properties.floor_height));
    }
  });
});
