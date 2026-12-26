import civic from '@/data/civicTrial.json';
import { describe, expect, it } from 'vitest';
import { BUILDING_PROGRAMS, DISTRICT_RULES, matchBuilding, matchCatalogue, parseDesignation } from './matching';
import { ZONING_CATALOGUE_BUILDINGS } from './ZoningCatalogueCard';
import type { ZoneInspection } from './types';
import catalogue from '@/features/referenceLayers/calgaryBylawCatalogue.json';
import { OCTOBER_BUILDING_ASSETS, COMMUNITY_BUILDING_ASSETS, FINAL_FIVE_BUILDING_ASSETS, CLAUDE_FIVE_TRIAL_ASSETS, PARKADE_BUILDING_ASSETS, LOCAL_TOWER_ASSETS } from '@/features/pickPlace/assetRegistry';
import { CLAUDE_BUILDING_RELEASE_ASSETS } from '@/features/pickPlace/claudeBuildingRelease';
import release from '@/data/claudeBuildingRelease.json';
import validation from '@/data/validationCatalogue.json';

// Named standalone revisions already belong to the Claude release roster.
const texturedRelease = validation.entries.filter(entry => entry.standalone_native && !entry.model_revision)
  .map(entry => ({ asset_id: entry.placement_id, variant_id: entry.variant_id, candidate: entry.sha256 }));
const releaseCohort = [...release.entries, ...texturedRelease];

const zone = (designation: string): ZoneInspection => ({ id: 'z', label: designation, source: 'Test', district: { designation } });
const model = (variant: string) => ZONING_CATALOGUE_BUILDINGS.find(a => a.model.variantId === variant)!;
const result = (variant: string, designation: string) => matchBuilding(model(variant), zone(designation));

describe('catalogue zoning screening', () => {
  it('retains every reviewed exact building programme while adding only the explicit release cohort', () => {
    expect(ZONING_CATALOGUE_BUILDINGS).toHaveLength(34 + OCTOBER_BUILDING_ASSETS.length + COMMUNITY_BUILDING_ASSETS.length
      + FINAL_FIVE_BUILDING_ASSETS.length + CLAUDE_FIVE_TRIAL_ASSETS.length + PARKADE_BUILDING_ASSETS.length
      + CLAUDE_BUILDING_RELEASE_ASSETS.length + LOCAL_TOWER_ASSETS.length + texturedRelease.length + civic.length);
    for (const asset of ZONING_CATALOGUE_BUILDINGS) {
      expect(BUILDING_PROGRAMS[asset.model.variantId]).toMatchObject({ revision: asset.model.revision });
    }
    expect(Object.keys(DISTRICT_RULES).sort()).toEqual(catalogue.districts.map(d => d.code).sort());
  });
  it('binds release programmes to exact revisions and refuses stale identities', () => {
    expect(release.entries).toHaveLength(27);
    expect(CLAUDE_BUILDING_RELEASE_ASSETS.map(asset => asset.id).sort())
      .toEqual(release.entries.map(entry => entry.asset_id).sort());
    expect(texturedRelease.map(entry => entry.asset_id).sort()).toEqual([
      'rlasm_folded_roof_market_hall', 'rlasm_passage_tower', 'rlasm_terraced_science_centre',
    ]);
    for (const entry of releaseCohort) {
      const asset = ZONING_CATALOGUE_BUILDINGS.find(candidate => candidate.id === entry.asset_id)!;
      expect(asset).toMatchObject({ readiness: 'ready', model: { variantId: entry.variant_id, revision: entry.candidate } });
      const program = BUILDING_PROGRAMS[entry.variant_id];
      expect(program).toMatchObject({ revision: entry.candidate, assumption: expect.any(String) });
      expect(program.components.length || program.review).toBeTruthy();
      const stale = { ...asset, model: { ...asset.model, revision: 'other' } };
      expect(matchBuilding(stale, zone('R-CG'))).toMatchObject({ status: 'review', program: undefined, uses: [] });
    }
  });
  it('includes non-retail and industrial uses and keeps uncertain operations under review', () => {
    expect(result('regional_hospital_contemporary_teaching', 'S-CI').uses).toContainEqual(
      expect.objectContaining({ use: 'Hospital', category: 'discretionary', section: '1055(1)' }));
    expect(result('cmu_dock_utilitarian', 'I-G').uses[0]?.use).toBe('General Industrial – Light');
    expect(result('ctrain_downtown_platform', 'R-CG')).toMatchObject({
      status: 'review', uses: [{ use: 'Public Transit System', section: '134(1)(b)' }],
    });
    expect(result('senior_garden_courtyard', 'M-H2')).toMatchObject({ status: 'review', uses: [] });
    for (const program of Object.values(BUILDING_PROGRAMS)) {
      for (const component of program.components) {
        expect(Object.values(DISTRICT_RULES).some(d => d.rules.some(r => component.includes(r.use))), component.join('/')).toBe(true);
      }
    }
  });
  it('retains conditions on supplemental uses and separates them from unconditional approvals', () => {
    const rules = (code: string, name: string) => DISTRICT_RULES[code].rules.filter(r => r.use === name);
    for (const code of ['R-CG', 'H-GO', 'R-2M', 'R-G']) {
      expect(rules(code, 'Child Care Service')).toEqual([
        expect.objectContaining({ category: 'discretionary', review: expect.stringContaining('existing') }),
      ]);
    }
    expect(rules('S-TUC', 'Storage Yard')).toEqual([
      expect.objectContaining({ category: 'discretionary', review: expect.stringContaining('1094(3)') }),
    ]);
    expect(result('ctrain_downtown_platform', 'R-CG').limit).toBeUndefined();
    expect(result('final-health-centre-v1', 'C-COR1').status).toBe('review');
  });
  it('keeps all five parkade revisions available but explicitly unclassified for zoning', () => {
    expect(PARKADE_BUILDING_ASSETS).toHaveLength(5);
    for (const asset of PARKADE_BUILDING_ASSETS) {
      const match = matchBuilding(asset, zone('CC-X'));
      expect(match.program?.revision).toBe(asset.model.revision);
      expect(match.status).toBe('review');
      expect(match.uses).toEqual([]);
      expect(match.program?.review).toMatch(/parking|parkade/i);
    }
  });
  it('screens declared Claude hotel and shop programmes but leaves unestablished occupancies under review', () => {
    expect(result('scottish_baronial_granite_tower', 'CC-X').uses).toEqual([expect.objectContaining({ use: 'Hotel' })]);
    expect(result('grand-magasin-belle-epoque', 'CC-X').uses).toEqual([expect.objectContaining({ use: 'Retail and Consumer Service' })]);
    for (const variant of ['parisian-corner-with-dome-zinc-mansard', 'mercat_modernista', 'montreal_civic_city_hall']) {
      const match = result(variant, 'CC-X');
      expect(match.status).toBe('review');
      expect(match.program?.revision).toBe(model(variant).model.revision);
      expect(match.program?.review).toBeTruthy();
      expect(match.uses).toEqual([]);
    }
  });
  it('does not transfer a researched use route to an unreviewed district', () => {
    const asset = model('infill_flat_roof_minimal');
    const program = { revision: asset.model.revision, components: [['Dwelling Unit']],
      assumption: 'A cluster with a particular access arrangement.',
      districtUseGroups: { 'H-GO': [['Dwelling Unit']] } };
    expect(matchBuilding(asset, zone('R-G'), program).status).toBe('review');
    expect(matchBuilding(asset, zone('R-G'), program).uses).toEqual([]);
    expect(matchBuilding(asset, zone('H-GO'), program).uses[0].use).toBe('Dwelling Unit');
  });
  it('retains known envelope conflicts even below the nominal height maximum', () => {
    const asset = model('infill_flat_roof_minimal');
    const program = { revision: asset.model.revision, components: [['Multi-Residential Development']],
      assumption: 'A full-width upper storey.', districtReview: { 'M-C1': 'Upper-storey cross-section conflicts with section 594.' } };
    const match = matchBuilding(asset, zone('M-C1'), program);
    expect(match.status).toBe('review');
    expect(match.reasons).toContain('Upper-storey cross-section conflicts with section 594.');
  });
  it('screens courtyard cottages by their cluster use and permanent modular apartments by occupancy', () => {
    expect(result('affordable_juniper_original', 'R-CG')).toMatchObject({
      status: 'discretionary', uses: [{ use: 'Cottage Housing Cluster', section: '527(2)(f)' }],
    });
    expect(DISTRICT_RULES['R-CGex'].rules).toContainEqual(expect.objectContaining({
      use: 'Cottage Housing Cluster', category: 'discretionary', definition: '175',
    }));
    const studios = model('affordable_switchback_original');
    expect(BUILDING_PROGRAMS[studios.model.variantId].components.flat()).not.toContain('Manufactured Home');
    expect(result(studios.model.variantId, 'R-CG').status).toBe('review');
    expect(result(studios.model.variantId, 'R-MH').status).toBe('review');
  });
  it('preserves full designations and rejects custom, DC, ambiguous or malformed modifiers', () => {
    expect(parseDesignation('MU-2f3.0h26d150')).toEqual({ code: 'MU-2', height: 26 });
    expect(parseDesignation('R-CGex')?.code).toBe('R-CGex');
    expect(parseDesignation('CR20-C20/R20')?.code).toBe('CR20-C20/R20');
    for (const code of ['DC48Z84', '123DC2020', 'R-CG / M-C1', 'MU-2 h26 h30', 'MU-2 h#', 'MU-2 h0', 'R-CG h100', 'My R-CG garden']) expect(parseDesignation(code)).toBeNull();
    expect(matchBuilding(model('infill_flat_roof_minimal'), { ...zone('R-CG'), custom: true }).status).toBe('review');
  });
  it('allows the same house in multiple districts and retains actual use categories', () => {
    expect(result('infill_flat_roof_minimal', 'R-CG').status).toBe('discretionary');
    expect(result('infill_flat_roof_minimal', 'R-G').status).toBe('permitted');
    expect(result('infill_flat_roof_minimal', 'R-Gm').status).toBe('discretionary');
    expect(result('infill_flat_roof_minimal', 'M-C1 d75').status).toBe('discretionary');
  });
  it('distinguishes side-by-side from stacked dwellings', () => {
    expect(result('infill_duplex', 'R-CG').uses[0].use).toBe('Semi-detached Dwelling');
    expect(result('montreal_duplex_plateau', 'R-CG').uses[0].use).toBe('Duplex Dwelling');
    expect(result('infill_duplex', 'R-C1').status).toBe('outside');
  });
  it('uses amended R-CG height and contextual ranges instead of assigning height from storeys', () => {
    expect(result('detached_infill_rammed_earth', 'R-CG').status).toBe('outside');
    expect(result('detached_infill_rammed_earth', 'R-CG').limit).toBe(10);
    expect(result('infill_duplex', 'R-C2').status).toBe('review');
    expect(result('med_villa_tuscan', 'R-1').status).toBe('review');
    expect(result('infill_flat_roof_minimal', 'R-C1').status).toBe('discretionary');
  });
  it('requires mapped heights and rejects an excessively tall model without silently scaling it', () => {
    expect(result('nordic_timber_mass_timber', 'MU-2').status).toBe('review');
    expect(result('nordic_timber_mass_timber', 'MU-2 h26').status).toBe('discretionary');
    expect(result('nordic_timber_mass_timber', 'MU-2 h20').status).toBe('outside');
    expect(result('glass_tower_blue_reflective', 'C-O h100').status).toBe('discretionary');
    expect(result('glass_tower_blue_reflective', 'C-O h50').status).toBe('outside');
    expect(result('nordic_timber_mass_timber', 'M-H1 h80').status).toBe('review');
  });
  it('requires every component in a mixed-use building', () => {
    expect(result('beltline_brick_modern', 'CC-MH').status).toBe('outside'); // housing yes, retail not listed
    const mixed = result('parisian_corner_cafe_culture', 'MU-2 h26');
    expect(mixed.status).toBe('discretionary');
    expect(mixed.uses.map(r => r.use)).toEqual(['Dwelling Unit', 'Restaurant: Food Service Only']);
  });
  it('does not transfer existing-building permitted uses onto new construction', () => {
    const library = result('mass_timber_biophilic_barn', 'MU-1 h26');
    expect(library.status).toBe('discretionary');
    expect(library.uses[0].section).toBe('1367(1)');
    expect(result('museum_earth_sheltered', 'R-C1').status).toBe('review');
  });
  it('keeps district prerequisites and grade access out of confirmed lists', () => {
    expect(result('reference_charcoal_gable_fourplex_v1', 'R-CG').status).toBe('review');
    expect(result('nordic_timber_mass_timber', 'H-GO').status).toBe('outside');
    const small = { ...model('nordic_timber_mass_timber'), nativeDimensions: [10, 10, 10] as [number, number, number] };
    expect(matchBuilding(small, zone('H-GO')).status).toBe('review');
  });
  it('requires all uses in the reviewed mixed programs and keeps their native heights', () => {
    for (const id of ['rndsqr_midrise_terraced_garden', 'art_deco_streamline_moderne']) {
      expect(result(id, 'MU-2 h26')).toMatchObject({ status: 'discretionary', uses: [
        { use: 'Dwelling Unit' }, { use: 'Retail and Consumer Service' },
      ] });
      expect(result(id, 'CC-MH').status).toBe('outside'); // no retail route
    }
    expect(result('art_deco_cream_terracotta', 'CC-X')).toMatchObject({ status: 'discretionary', uses: [
      { use: 'Office' }, { use: 'Retail and Consumer Service' },
    ] });
    expect(result('art_deco_cream_terracotta', 'MU-2 h26').status).toBe('outside');
  });
  it('uses the actual large worship program, never the smallest class that fits a district', () => {
    for (const id of ['timber_sanctuary_church_glazed_gable', 'gothic_community_church_single_spire']) {
      const match = result(id, 'CC-X'); // lists Small and Medium, not Large
      expect(match.status).toBe('outside');
      expect(match.uses).toEqual([]);
      expect(match.reasons.join(' ')).toContain('Place of Worship – Large');
    }
  });
  it('distinguishes declared household programs from architectural names and keeps frontage conditions', () => {
    expect(result('minimalist_infill_brick_monolith', 'R-G')).toMatchObject({ status: 'permitted', uses: [{ use: 'Single Detached Dwelling' }] });
    const tall = result('contemporary_townhouse_timber_screen', 'R-G');
    expect(tall.status).toBe('outside');
    expect(tall.height).toBeGreaterThan(16);
    expect(tall.reasons.join(' ')).toMatch(/exceeds the 12 m/);
    const rowhouse = result('reference_charcoal_gable_fourplex_v1', 'R-G');
    expect(rowhouse).toMatchObject({ status: 'permitted', uses: [{ use: 'Rowhouse Building' }] });
    expect(rowhouse.program?.conditions?.join(' ')).toMatch(/public street/);
    expect(rowhouse.program?.components.flat()).not.toContain('Townhouse');
  });
  it('retains explicit operator assumptions and the correctly cited community-hall routes', () => {
    for (const code of ['CC-MHX', 'CR20-C20/R20', 'S-SPR']) {
      const hall = result('rec_centre_timber_hall', code);
      expect(hall.uses).toEqual([expect.objectContaining({ use: 'Community Recreation Facility', category: 'discretionary', definition: '169' })]);
      expect(hall.status).toBe(code === 'S-SPR' ? 'review' : 'discretionary'); // unresolved S-SPR height
      expect(hall.program?.classification).toMatchObject({ basis: 'teaching', evidence: expect.stringContaining('non-profit') });
    }
    const school = result('biophilic_mass_timber_campus', 'CC-X');
    expect(school.uses).toEqual([expect.objectContaining({ use: 'Post-secondary Learning Institution' })]);
    expect(school.program?.components.flat()).not.toContain('School – Private');
    expect(result('brewery_crystal_brewhouse', 'CC-X').program?.conditions?.join(' ')).toContain('150 m²');
  });
  it('matches the brewhouse and campus to their defined uses in the district lists', () => {
    for (const [district, section] of [['CC-X', '1164(3)'], ['CC-COR', '1181(3)'], ['C-C1', '740(3)']]) {
      expect(result('brewery_crystal_brewhouse', district).uses).toContainEqual(
        expect.objectContaining({ use: 'Brewery, Winery and Distillery', category: 'discretionary', definition: '156.1', section }),
      );
    }
    expect(result('biophilic_mass_timber_campus', 'CR20-C20/R20').uses).toContainEqual(
      expect.objectContaining({ use: 'Post-secondary Learning Institution', category: 'discretionary', definition: '263', section: '1307(3)' }),
    );
  });
  it('does not confirm a known passenger station from a café or infrastructure-sounding district', () => {
    for (const code of Object.keys(DISTRICT_RULES)) {
      const station = result('station_victorian_iron_glass', code);
      expect(station.status).toBe('review');
      expect(station.uses).toEqual([]);
      expect(station.program?.review).toBeUndefined();
      expect(station.reasons.join(' ')).toContain('rail operator');
    }
  });
  it('fails safely when a model changes, lacks dimensions or loses placement eligibility', () => {
    const home = model('infill_flat_roof_minimal');
    expect(matchBuilding({ ...home, model: { ...home.model, revision: 'new' } }, zone('R-G'))).toMatchObject({ status: 'review', program: undefined });
    expect(matchBuilding({ ...home, nativeDimensions: undefined }, zone('R-G')).status).toBe('review');
    expect(matchCatalogue([{ ...home, readiness: 'candidate' }], zone('R-G'))).toHaveLength(0);
  });
});
