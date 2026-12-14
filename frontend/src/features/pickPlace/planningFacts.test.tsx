import '@testing-library/jest-dom/vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { SiteZone } from '@/types';
import { resolveManualParkAccess } from '@/components/viewer/globe/parkAccessConnections';
import { bufferLineToPolygon } from '@/utils/roadGeometry';
import { assetForZone, placeAsset, placementProperties } from './catalogue';
import { BUILDING_PROGRAMS, PARK_PROGRAMS } from '@/features/zoningCatalogue/matching';
import { CLASSROOM_CHOICES } from './canonicalCatalogue';
import { ALL_MANUAL_STREET_ASSETS } from './assetRegistry';
import { rectangleAt } from './geometry';
import { buildingPlanningFacts } from './buildingPlanningFacts';
import { parkPlanningFacts } from './parkPlanningFacts';
import { GenericPlanningInformation } from './GenericPlanningInformation';
import { streetPlanningFacts } from './streetPlanningFacts';
import { customStreetProperties } from './customStreetSection';

afterEach(cleanup);
const centre = [-114.13835, 51.03899];
function object(id: string) {
  const asset = placeAsset(id);
  const zone = { id, zone_type: asset.zoneType, coordinates: rectangleAt(centre, asset.width, asset.depth),
    properties: placementProperties(asset) } as SiteZone;
  return { zone, asset };
}

it('keeps every selectable planning card bounded and avoids unsupported traffic figures', () => {
  const line = [[-114.12, 51.03], [-114.121, 51.03]];
  for (const choice of CLASSROOM_CHOICES) {
    for (const asset of choice.placements) {
      const road = asset.kind === 'street';
      const coordinates = road ? bufferLineToPolygon(line, asset.sectionWidth) : rectangleAt(centre, asset.width, asset.depth);
      const zone = { id: asset.id, zone_type: road ? 'road' : asset.zoneType, coordinates,
        properties: road ? { ...asset.properties, plan_centerline: line } : placementProperties(asset, 1100, coordinates) } as SiteZone;
      const summary = road || asset.zoneType === 'road' ? streetPlanningFacts(zone).summary
        : asset.zoneType === 'building' ? buildingPlanningFacts(zone, asset, undefined, true)
        : parkPlanningFacts({ zone, asset, calgary: true });
      if (!road && asset.zoneType === 'building') {
        expect(BUILDING_PROGRAMS[asset.model.variantId]?.revision, asset.id).toBe(asset.model.revision);
      }
      if (!road && asset.zoneType === 'green_space') {
        expect(PARK_PROGRAMS[asset.id], asset.id).toMatchObject({ variantId: asset.model.variantId, revision: asset.model.revision });
      }
      expect(summary.facts.length, asset.id).toBeGreaterThan(0);
      expect(summary.facts.length, asset.id).toBeLessThanOrEqual(4);
      expect(JSON.stringify(summary), asset.id).not.toMatch(/NaN|undefined|Infinity|veh\/h/);
    }
  }
});

it('uses a measured outline for an old building without implying yield or floor area', () => {
  const zone = { id: 'drawing', zone_type: 'building', coordinates: rectangleAt(centre, 20, 15), properties: {} } as SiteZone;
  render(<GenericPlanningInformation zone={zone} />);
  expect(screen.getByText('300 m²')).toBeVisible();
  expect(screen.queryByText(/dwelling|gross floor area|FAR/)).toBeNull();
});

it('recognizes only the superseded counts on unchanged fixed models', () => {
  for (const [id, previous, corrected] of [
    ['validation_contemporary_townhouse_timber_screen', 2, 5],
    ['validation_rndsqr_midrise_terraced_garden', 3, 4],
    ['validation_minimalist_infill_brick_monolith', 2, 3],
    ['validation_cast_iron_italianate', 5, 3],
    ['validation_beltline_brick_modern', 4, 5],
  ] as const) {
    const { zone, asset } = object(id);
    const read = (floors: number) => buildingPlanningFacts({
      ...zone, properties: { ...zone.properties, floors, floor_count: floors },
    }, asset);
    expect(asset.storeyProgram).toMatchObject({ minStoreys: corrected, maxStoreys: corrected, nativeStoreys: corrected });
    expect(zone.properties?.floor_count).toBe(corrected);
    expect(read(previous).facts).toEqual(read(corrected).facts);
    expect(read(previous).facts.some(row => row.value.includes(`${corrected} storeys`))).toBe(true);
    expect(read(7).facts.some(row => row.label.includes('gross floor area'))).toBe(false);
  }
});

it('identifies older drawings and repeating plots without assigning a fixed model yield', () => {
  const drawing: SiteZone = { id: 'reference', zone_type: 'building', coordinates: rectangleAt(centre, 20, 15),
    project_id: 'trial', color: '#ffffff', sort_order: 0, created_at: '', updated_at: '',
    properties: { development_archetype_id: 'vertical_farm_indoor_agriculture' } };
  expect(buildingPlanningFacts(drawing).facts[0].label).toBe('Design reference');
  for (const id of ['craftsman_bungalow', 'infill_home']) {
    const { zone } = object(id);
    zone.properties = { ...zone.properties, native_home_plot: true };
    const summary = buildingPlanningFacts(zone, assetForZone(zone), undefined, true);
    expect(summary.facts[0].value).toBe('Residential');
    expect(JSON.stringify(summary)).not.toMatch(/modelled dwelling|estimated dwelling|permitted/);
  }
});

it('keeps recorded zeros, withholds superseded quantities and checks the complete variant identity', () => {
  const { zone, asset } = object('validation_contemporary_townhouse_timber_screen');
  const recorded = buildingPlanningFacts({ ...zone, properties: { ...zone.properties, unit_count: 0, gross_floor_area_m2: 360 } }, asset);
  expect(recorded.facts[0].value).toContain('0 recorded dwellings');
  expect(recorded.facts.some(row => row.value === '360 m²')).toBe(true);
  expect(recorded.details.some(row => row.label.includes('FAR'))).toBe(false);
  for (const change of [{ pick_place_model_revision: 'unknown' }, { development_selected_variant_id: 'other' },
    { pick_place_asset: 'other' }, { building_footprint_scale: 1.2 }, { native_home_plot: true }]) {
    const summary = buildingPlanningFacts({ ...zone, properties: { ...zone.properties, ...change } }, asset, undefined, true);
    expect(JSON.stringify(summary)).not.toMatch(/modelled dwelling|gross floor area|reference lot/);
  }
});

it('flags a tall housing model in R-CG and requires separate review for Direct Control', () => {
  const { zone, asset } = object('validation_contemporary_townhouse_timber_screen');
  const examples = buildingPlanningFacts(zone, asset, undefined, true);
  expect(examples.facts.slice(-1)[0]?.value).toMatch(/R-CG.*above 10 m/);
  const dc = buildingPlanningFacts(zone, asset, { id: 'dc', label: 'DC', source: 'City', district: { designation: 'DC' } }, true);
  expect(dc.facts.slice(-1)[0]?.value).toMatch(/DC.*review required/);
  expect(JSON.stringify(buildingPlanningFacts(zone, asset))).not.toContain('R-CG');
});

it('uses the verified occupied levels and office browsing group without assuming parcel permission', () => {
  const garden = object('validation_rndsqr_midrise_terraced_garden');
  const office = object('rlasm_passage_tower');
  expect(buildingPlanningFacts(garden.zone, garden.asset).facts.some(row => row.value.includes('4 storeys'))).toBe(true);
  expect(office.asset.calgaryGuide.groupId).toBe('offices');
  const facts = buildingPlanningFacts(office.zone, office.asset, undefined, true).facts;
  expect(facts[0].value).toBe('Office');
  expect(JSON.stringify(facts)).not.toMatch(/permitted|dwelling/);
});

it.each(['blocked','unresolved'] as const)('keeps a %s park link as optional planning information', status => {
  const park = object('flexible_pocket_park_v1');
  const summary = parkPlanningFacts({ ...park, access: {
    parkZoneId: park.zone.id, status, connections: [], paths: [], reason: 'Check the sidewalk.'
  } });
  expect(summary.facts.find(row => row.label === 'Walking connections')?.value).toBe('No walking link modelled');
  expect(summary.notes).toContain('Check the sidewalk.');
});

it('separates building form from unverified occupancy and flexible amenities from installed features', () => {
  const station = object('final_transit_pavilion');
  const facts = buildingPlanningFacts(station.zone, station.asset);
  expect(facts.facts[0]).toEqual({ label: 'Building type', value: 'Transit pavilion and café' });
  const flexible = object('flexible_pocket_park_v1');
  expect(parkPlanningFacts(flexible).facts[1].label).toBe('Planned amenities');
  const tiny = { ...flexible.zone, coordinates: rectangleAt(centre, 2, 2) };
  expect(parkPlanningFacts({ ...flexible, zone: tiny }).facts.some(fact => fact.label === 'Planned amenities')).toBe(false);
});

it('matches the report’s metric projection for the saved Westbrook tennis garden', () => {
  const { zone, asset } = object('native-park:student_tennis_garden_v2--native-v1');
  const coordinates = [
    [-114.13803784402356, 51.038735777937475], [-114.13749067817014, 51.038735777937475],
    [-114.13749067817014, 51.03924422206252], [-114.13803784402356, 51.03924422206252],
  ];
  // student_report.py measures the unclipped, non-overlapping park at 2,171.20 m².
  const summary = parkPlanningFacts({ asset, zone: { ...zone, coordinates } });
  expect(summary.facts[0].value).toContain('2,171 m²');
});

it('shows fixed amenities only for their reviewed layout and distinguishes planning assumptions', () => {
  const tennis = object('native-park:student_tennis_garden_v2--native-v1');
  tennis.zone.properties = placementProperties(tennis.asset, 1100, tennis.zone.coordinates);
  expect(parkPlanningFacts(tennis).facts.find(row => row.label === 'Amenities')?.value).toContain('Tennis court');
  const stale = { ...tennis.zone, properties: { ...tennis.zone.properties, pick_place_model_revision: 'changed' } };
  expect(JSON.stringify(parkPlanningFacts({ zone: stale, asset: tennis.asset }))).not.toContain('Tennis court');
  const tower = object('claude_trial_brick_podium_condo_tower');
  const facts = buildingPlanningFacts(tower.zone, tower.asset);
  expect(facts.facts[0].value).toContain('88 estimated dwellings');
  // Its tight placement rectangle does not define a development lot.
  expect(facts.details.some(row => row.label.includes('FAR'))).toBe(false);
  expect(facts.notes?.join(' ')).toContain('Planning assumption');
  const amended = buildingPlanningFacts({ ...tower.zone, properties: { ...tower.zone.properties, unit_count: 76 } }, tower.asset);
  expect(amended.facts[0].value).toContain('76 recorded dwellings');
  expect(amended.notes?.join(' ')).not.toContain('88 homes');
  const seniors = object('claude_trial_garden_court_senior_residence');
  const review = buildingPlanningFacts(seniors.zone, seniors.asset);
  expect(JSON.stringify(review.facts)).not.toMatch(/0 (estimated|modelled) dwellings/);
  expect(review.notes?.join(' ')).toContain('care services');
});

it('updates the neighbourhood park connection when its adjacent street is removed', () => {
  const { zone, asset } = object('neighbourhood_park');
  const park = { ...zone, coordinates: rectangleAt(centre, 70, 60) };
  const section = ALL_MANUAL_STREET_ASSETS.find(row => row.id === 'calgary_local_draft3_v1')!;
  const line = [[centre[0] - 0.001, centre[1] + 41 / 111320], [centre[0] + 0.001, centre[1] + 41 / 111320]];
  const street = { ...zone, id: 'street', zone_type: 'road' as const, coordinates: bufferLineToPolygon(line, 16),
    properties: { ...section.properties, plan_centerline: line } };
  const boundary = { ...zone, id: 'site', zone_type: 'site_boundary' as const, is_active_boundary: true,
    coordinates: rectangleAt(centre, 180, 116), properties: { terrain_elevation_m: 1112.42 } };
  function check(zones: SiteZone[]) {
    const access = resolveManualParkAccess([boundary, ...zones]).parks.find(plan => plan.parkZoneId === zone.id);
    return parkPlanningFacts({ zone: park, asset, access }).facts.find(row => row.label === 'Walking connections')?.value;
  }
  expect(check([park, street])).toMatch(/link.*sidewalk/);
  expect(check([park])).not.toMatch(/link.*sidewalk/);
});

it('invalidates study capacity on a lane change and keeps weekday observations in details', () => {
  const line = [[-114.12, 51.03], [-114.121, 51.03]];
  const zone = { ...object('neighbourhood_park').zone, zone_type: 'road' as const,
    coordinates: bufferLineToPolygon(line, 6), properties: { plan_centerline: line,
      ...customStreetProperties({ version: 1, name: 'Local', rightOfWay: 6,
        bands: [{ type: 'travel_lane', width: 3 }, { type: 'travel_lane', width: 3 }] }) } };
  const data = { kind: 'study', location: 'EB at A', period: 'AM', source: 'Test study, 2026', value: 880,
    section: streetPlanningFacts(zone).section };
  const read = (changes = {}) => streetPlanningFacts({ ...zone,
    properties: { ...zone.properties, planning_traffic: data, ...changes } }).summary;
  expect(read().facts.slice(-1)[0]?.value).toContain('880 veh/h');
  const daily = read({ planning_traffic: { ...data, kind: 'daily' } });
  expect(JSON.stringify(daily.facts)).not.toContain('880');
  expect(JSON.stringify(daily.details)).toContain('880 veh/day');
  expect(JSON.stringify(read(customStreetProperties({ version: 1, name: 'Shared', rightOfWay: 6,
    bands: [{ type: 'travel_lane', width: 3 }, { type: 'sidewalk', width: 3 }] })))).not.toContain('880');
});
