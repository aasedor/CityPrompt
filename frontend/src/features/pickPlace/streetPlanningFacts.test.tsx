import '@testing-library/jest-dom/vitest';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { SiteZone } from '@/types';
import { ALL_MANUAL_STREET_ASSETS, PATHWAY_ASSETS, STREET_ASSETS, type StreetAsset } from './assetRegistry';
import { customStreetProperties } from './customStreetSection';
import { streetPlanningFacts } from './streetPlanningFacts';
import { StreetRoutePanel } from './StreetRoutePanel';
import { bufferLineToPolygon } from '@/utils/roadGeometry';

afterEach(cleanup);
const line = [[-114.124, 51.03], [-114.122, 51.03]];
const street = (asset: StreetAsset) => ({
  id: 'street', project_id: 'trial', color: '#ffffff', sort_order: 0, created_at: '', updated_at: '', zone_type: 'road', coordinates: bufferLineToPolygon(line, asset.sectionWidth),
  properties: { ...asset.properties, plan_centerline: line },
} as SiteZone);
const collector = ALL_MANUAL_STREET_ASSETS.find(asset => asset.id === 'calgary_collector_draft3_v1')!;
const panel = (zone: SiteZone, save = vi.fn()) => <StreetRoutePanel zone={zone} disabled={false}
  onClose={vi.fn()} onReshape={vi.fn()} onMore={vi.fn()} onDelete={vi.fn()} onUpdateDesign={save} />;
const info = () => within(screen.getByRole('region', {name: 'Planning information'}));

it('classifies saved design references without granting car capacity to cycling or walking sections', () => {
  const read = (id: string) => streetPlanningFacts({ ...street(collector), properties: {
    road_archetype_id: id, road_selected_variant_id: id + '_v1', plan_centerline: line,
  } });
  expect(read('separated_bike_lane')).toMatchObject({ roadTraffic: false, summary: { facts: expect.arrayContaining([
    { label: 'Design type', value: 'Cycle route' },
  ]) } });
  expect(read('pedestrian_promenade').roadTraffic).toBe(false);
  expect(read('protected_intersection_diagram').roadTraffic).toBe(false);
  expect(read('dedicated_cycle_bridge').roadTraffic).toBe(false);
  expect(read('urban_vehicular_bridge').summary.facts[0].value).toBe('Road bridge');
  expect(read('traffic_calmed_local_street').summary.facts[0].value).toBe('Local street');
  expect(read('raised_crossing_collector').summary.facts[0].value).toBe('Collector');
  expect(read('light_rail_tram_avenue').summary.facts[0].value).toBe('Transit corridor');
});

it('reads the exact City section and omits capacity until evidence is entered', () => {
  render(panel(street(collector)));
  expect(info().getByText('Collector')).toBeVisible();
  expect(info().getByText(/23 m.*2 travel lanes/)).toBeVisible();
  expect(info().getByText(/Shared path/)).toBeVisible();
  expect(info().queryByText(/veh\/h/)).toBeNull();
  expect(ALL_MANUAL_STREET_ASSETS.every(asset => asset.calgaryGuide.basis === 'draft_manual')).toBe(true);
});

it('distinguishes custom transit from travel lanes and hides car traffic on a path', () => {
  const custom = customStreetProperties({ version: 1, name: 'Custom transit', rightOfWay: 8.5,
    bands: [{type:'sidewalk',width:2},{type:'transit_lane',width:3.5},{type:'travel_lane',width:3}] });
  const view = render(panel({ ...street(collector), properties: { ...custom, plan_centerline: line } }));
  expect(info().getByText(/8.5 m.*1 travel lane$/)).toBeVisible();
  expect(info().getByText(/^Sidewalk · Transit lane$/)).toBeVisible();
  view.rerender(panel(street(PATHWAY_ASSETS[0])));
  expect(info().getByText('Pathway')).toBeVisible();
  expect(screen.getByText(/Paths can stand alone/)).toBeVisible();
  expect(screen.queryByText(/junctions stay connected/)).toBeNull();
  expect(info().queryByText(/traffic data|travel lane|veh\/h/i)).toBeNull();
  const brt = STREET_ASSETS.find(asset => asset.id === 'brt_bus_rapid_transit_corridor_v0')!;
  view.rerender(panel(street(brt)));
  expect(info().queryByText(/4 travel lanes/)).toBeNull();
});

it('saves a directional scenario, invalidates changed routes and keeps measured counts distinct', () => {
  const save = vi.fn();
  const zone = street(collector);
  const view = render(panel(zone, save));
  fireEvent.click(info().getByText('Planning details'));
  fireEvent.change(info().getByLabelText('Traffic data'), { target: { value: 'signal' } });
  for (const [label, value] of [['Location and direction', 'Eastbound through at Elm'], ['Period', 'AM peak'],
    ['Lane group flow during green (veh/h)', '1800'], ['Effective green (%)', '50']]) {
    fireEvent.change(info().getByLabelText(label), { target: { value } });
  }
  fireEvent.click(info().getByText('Save traffic data'));
  const saved = { ...zone, ...save.mock.calls[0][0] };
  view.rerender(panel(saved, save));
  expect(info().getByText(/900 veh\/h.*Eastbound through at Elm/)).toBeVisible();
  view.rerender(panel({ ...saved, properties: { ...saved.properties, plan_centerline: [line[0], [-114.12, 51.03]] } }, save));
  expect(info().queryByText(/900 veh\/h/)).toBeNull();
  view.rerender(panel(saved, save));
  fireEvent.change(info().getByLabelText('Traffic data'), { target: { value: 'count' } });
  for (const [label, value] of [['Source and date', 'Example count, 2025'], ['Vehicles per hour', '413']]) {
    fireEvent.change(info().getByLabelText(label), { target: { value } });
  }
  fireEvent.click(info().getByText('Save traffic data'));
  view.rerender(panel({ ...zone, ...save.mock.calls[1][0] }, save));
  expect(info().getByText('Observed traffic')).toBeVisible();
  expect(info().getByText(/413 veh\/h/)).toBeVisible();
  expect(info().queryByText('Estimated approach capacity')).toBeNull();
});
