import { expect, it } from 'vitest';
import type { SiteZone } from '@/types';
import { placeAsset, placementProperties } from '@/features/pickPlace/catalogue';
import { ALL_MANUAL_STREET_ASSETS } from '@/features/pickPlace/assetRegistry';
import { streetPlanningFacts } from '@/features/pickPlace/streetPlanningFacts';
import { rectangleAt } from '@/features/pickPlace/geometry';
import { reportSelections } from './selectionSchedules';

const centre = [-114.13835, 51.03899];
const saved = { updated_at: '2026-12-11T15:00:00Z', sort_order: 0, project_id: 'p', color: '#ffffff', created_at: '' };
const object = (id: string): SiteZone => {
  const a = placeAsset(id);
  const coordinates = rectangleAt(centre, a.width, a.depth);
  return { ...saved, id, zone_type: a.zoneType, coordinates, properties: placementProperties(a, 1112, coordinates) };
};

it('distinguishes drawn park bounds from the retained layout after a parcel edit', () => {
  const park = object('native-park:student_tennis_garden_v2--native-v1');
  const facts = (zone: SiteZone) => reportSelections([zone], [], [])[0].facts[0].value;
  expect(facts(park)).not.toContain('Fixed layout');
  const larger = { ...park, coordinates: rectangleAt(centre, 45, 62) };
  expect(facts(larger)).toContain('45 × 62 m bounds · Fixed layout 38.3 × 56.6 m');
  expect(facts(object('flexible_pocket_park_v1'))).not.toContain('Fixed layout');
});

it('uses the same selected programme and fitted park without repeating the report quantities', () => {
  const tower = object('claude_trial_brick_podium_condo_tower');
  const park = object('native-park:student_tennis_garden_v2--native-v1');
  const rows = reportSelections([tower, park, { ...tower, updated_at: '' }], [], []);
  expect(rows).toHaveLength(2);
  expect(rows[0].facts).toContainEqual({ label: 'Use', value: 'Mixed use' });
  expect(rows[0].facts).toContainEqual({ label: 'Size', value: '13 storeys · 50.1 m high · 42 × 32 m' });
  expect(rows[0].facts).toContainEqual({ label: 'Calgary district examples', value: 'MU-1 (review) · MU-2 (review)' });
  expect(JSON.stringify(rows[0])).not.toMatch(/12,300|88 estimated dwellings/);
  expect(JSON.stringify(rows[1])).toMatch(/Tennis court/);
  const outside = { ...tower, coordinates: rectangleAt([-123.12, 49.28], 20, 20) };
  expect(JSON.stringify(reportSelections([outside], [], []))).not.toContain('MU-1');
});

it('only includes saved traffic data for the exact selected street section', () => {
  const collector = ALL_MANUAL_STREET_ASSETS.find(asset => asset.id === 'calgary_collector_draft3_v1')!;
  const line = [centre, [-114.136, 51.03899]];
  const road: SiteZone = { ...saved, id: 'road', zone_type: 'road', coordinates: rectangleAt(centre, 170, 23),
    properties: { ...collector.properties, plan_centerline: line } };
  const traffic = { kind: 'signal', location: 'Eastbound', period: 'AM peak', value: 1800, green: 50, section: streetPlanningFacts(road).section };
  const withTraffic = { ...road, properties: { ...road.properties, planning_traffic: traffic } };
  const [entry] = reportSelections([withTraffic], [], []);
  expect(entry.facts).toContainEqual({ label: 'Road classification', value: 'Collector' });
  expect(entry.traffic_section).toBe(traffic.section);
  expect(JSON.stringify(entry)).not.toContain('veh/h');
  const moved = { ...withTraffic, properties: { ...withTraffic.properties, plan_centerline: [centre, [-114.131, 51.03899]] } };
  expect(reportSelections([moved], [], [])[0].traffic_section).toBeUndefined();
});
