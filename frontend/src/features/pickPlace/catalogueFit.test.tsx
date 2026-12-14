import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { SiteZone } from '@/types';
import rules from '@/data/catalogueFits.json';
import { reportSelections } from '../studentReports/selectionSchedules';
import { buildPlanRequestForItem, deriveItems } from '../legoAssembly/communityCompiler';
import { prepareBuildingOnlyScene } from '../legoAssembly/buildingOnlyScene';
import { assetForZone, placeAsset, placementProperties } from './catalogue';
import { rectangleAt, rectangleDimensions } from './geometry';
import { editableFit, fittedProperties, fitHeight, readFit, scales } from './catalogueFit';
import { fitSpans, mapPosition } from './fitSpans';
import { standaloneNativeBuildingBinding } from './validationNativeBuildingBinding';
import { fitCoordinates } from './DesignFitControls';
import { ReshapePanel } from './ReshapePanel';
import { buildingPlanningFacts } from './buildingPlanningFacts';

afterEach(cleanup);

it.each(rules.filter((rule) => rule.staticUrl))('fits only the registered static source for $asset', (rule) => {
  const { asset, zone } = building(rule.asset);
  const fit = { ...editableFit(asset, zone.properties!)!, width: 1.25, depth: 0.75 };
  const properties = fittedProperties(zone.properties!, fit);
  expect(standaloneNativeBuildingBinding({ properties })?.local_url).toBe(rule.staticUrl);
  expect(
    standaloneNativeBuildingBinding({
      properties: { ...properties, validation_native_url: '/wrong.glb' },
    }),
  ).toBeUndefined();

  const source = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(50, 3, 50), new THREE.MeshStandardMaterial());
  mesh.name = 'CLAY_WALL';
  source.add(mesh);
  const result = prepareBuildingOnlyScene(source, rule.staticUrl, properties);
  const size = new THREE.Box3().setFromObject(result.clone, true).getSize(new THREE.Vector3());
  expect(size.x).toBeCloseTo(50 + rule.width / 4);
  expect(size.z).toBeCloseTo(50 - rule.depth / 4);
  expect(prepareBuildingOnlyScene(source, '/wrong.glb', properties).ownedGeometries).toHaveLength(0);
  result.ownedGeometries.forEach((g) => g.dispose());
});

it.each([
  ['validation_contemporary_townhouse_timber_screen', 2, 5],
  ['validation_rndsqr_midrise_terraced_garden', 3, 4],
] as const)('restores native dimension controls for an unchanged older %s', (id, previous, current) => {
  const asset = placeAsset(id);
  const props = { ...placementProperties(asset), floor_count: previous, floors: previous };
  const fit = editableFit(asset, props);
  expect(fit).toMatchObject({ floors: current, width: 1, depth: 1 });
  expect(props.floor_count).toBe(previous);
  expect(editableFit(asset, { ...props, floors: 8 })).toBeUndefined();
  expect(editableFit(asset, { ...props, height_m: 100 })).toBeUndefined();
  expect(editableFit(asset, { ...props, development_height_override_m: 15 })).toBeUndefined();
  expect(editableFit(asset, { ...props, pick_place_model_revision: 'different' })).toBeUndefined();
});

it.each([0.75, 0.875, 1.125, 1.25])('keeps the shed doors and roof line intact at width %s', (width) => {
  const { asset, zone } = building('clay_industrial_gabled_metal_shed');
  const fit = { ...editableFit(asset, zone.properties!)!, width };
  const properties = fittedProperties(zone.properties!, fit);
  expect(readFit(properties)?.width).toBe(width);
  expect(buildingPlanningFacts({ ...zone, properties }, asset).facts).toContainEqual({
    label: 'Estimated gross floor area', value: `${Math.round(12 * width * 21)} m²`,
  });
  const source = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  // Measured gable ends, cladding tops between ridge and eave, and the door jambs.
  const points = [-6, -4, -2, 0, 2, 4, 6].flatMap((x) => [x, 8.2 - 0.35 * Math.abs(x), 10.5]);
  points.push(-2.01, 4.77, 10.25, 2.25, 4.77, 10.25);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
  mesh.name = 'CLAY_TRIM';
  source.add(mesh);
  const result = prepareBuildingOnlyScene(source, fit.rule.revision, properties);
  const pos = result.ownedGeometries[0].getAttribute('position');
  expect(pos.getX(6)).toBeCloseTo(6 * width);
  expect(pos.getX(8) - pos.getX(7)).toBeCloseTo(4.26);
  for (let i = 0; i < 7; i++) {
    expect(pos.getY(i)).toBeCloseTo(8.2 - (2.1 * Math.abs(pos.getX(i))) / (6 * width), 4);
  }
  result.ownedGeometries.forEach((g) => g.dispose());
  geometry.dispose();
  mesh.material.dispose();
});

it('keeps the narrowed shed gable clear of the upper corner of the loading door', () => {
  const { asset, zone } = building('clay_industrial_gabled_metal_shed');
  const fit = { ...editableFit(asset, zone.properties!)!, width: 0.75 };
  const source = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  // Original triangle between the slab corner, ridge and right jamb.
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([6, 0.14, 10.5, 0, 8.2, 10.5, 2.32, 4.8, 10.5], 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
  mesh.name = 'CLAY_WALL';
  source.add(mesh);
  const result = prepareBuildingOnlyScene(source, fit.rule.revision, fittedProperties(zone.properties!, fit));
  const pos = result.ownedGeometries[0].getAttribute('position');
  expect(pos.count).toBeGreaterThan(3);
  for (let i = 0; i < pos.count; i += 3) {
    const tri = [i, i + 1, i + 2];
    if (tri.some((j) => pos.getY(j) < 4.799)) {
      expect(Math.min(...tri.map((j) => pos.getX(j)))).toBeGreaterThanOrEqual(2.319);
    }
  }
  result.ownedGeometries.forEach((g) => g.dispose());
  geometry.dispose();
  mesh.material.dispose();
});

it.each(rules.filter((r) => r.xBands))('preserves the protected spans of $asset at every slider step', (rule) => {
  for (const [knots, size] of [
    [rule.xBands, rule.width],
    [rule.zBands, rule.depth],
  ] as const) {
    if (!knots) continue; // The other axis may use an existing repeating-bay recipe.
    expect(knots.length % 2).toBe(0);
    expect(knots.length).toBeGreaterThanOrEqual(2);
    for (const scale of scales) {
      const delta = size * (scale - 1);
      const map = fitSpans(knots, delta);
      const before = knots[0] - 1;
      const after = knots[knots.length - 1] + 1;
      expect(mapPosition(before, map)).toBeCloseTo(before - delta / 2);
      expect(mapPosition(after, map)).toBeCloseTo(after + delta / 2);
      knots.slice(1).forEach((b, i) => {
        const a = knots[i];
        expect(b).toBeGreaterThan(a);
        const length = mapPosition(b, map) - mapPosition(a, map);
        expect(length).toBeGreaterThan(0);
        if (i % 2 === 1) expect(length).toBeCloseTo(b - a, 6);
      });
    }
  }
});

it('keeps four porchlight homes and updates both reported dimensions after a round trip', () => {
  const { asset, zone } = building('clay_affordable_porchlight_original');
  const initial = editableFit(asset, zone.properties!)!;
  const resized = [0.75, 1.25].map((scale) => {
    const properties = fittedProperties(zone.properties!, { ...initial, width: scale, depth: scale });
    const saved = JSON.parse(
      JSON.stringify({ ...zone, properties, coordinates: fitCoordinates(zone, properties) }),
    );
    const popup = buildingPlanningFacts(saved, asset).facts;
    const report = reportSelections([saved], [], [])[0].facts;
    expect(popup[0].value).toContain('4 modelled dwellings');
    const size = popup.find((fact) => fact.label === 'Size')!;
    expect(report).toContainEqual(size);
    return size.value;
  });
  expect(resized[0]).toContain('16.5 × 6.75 m');
  expect(resized[1]).toContain('27.5 × 11.25 m');
});

it('keeps the off-centre seniors entry on its door when resizing and resetting', () => {
  const { asset, zone } = building('final_seniors_apartments');
  const initial = editableFit(asset, zone.properties!)!;
  const wide = fittedProperties(zone.properties!, { ...initial, width: 1.25, depth: 0.75 });
  const narrow = fittedProperties(wide, { ...initial, width: 0.75, depth: 1.25 });
  const reset = fittedProperties(narrow, initial);
  expect(wide.pedestrian_building_entrance).toMatchObject({
    xM: expect.closeTo(-5.142857),
    yM: expect.closeTo(-5.19),
  });
  expect(reset.pedestrian_building_entrance).toMatchObject({ xM: expect.closeTo(-4), yM: expect.closeTo(-7.19) });
});

it('moves the doorway as a whole and preserves its size on the fitted geometry', () => {
  const { asset, zone } = building('clay_affordable_porchlight_original');
  const initial = editableFit(asset, zone.properties!)!;
  const src = new THREE.Group();
  const door = new THREE.BoxGeometry(0.91, 2.18, 0.055).translate(-6.6, 1.245, 4.275);
  const mesh = new THREE.Mesh(door, new THREE.MeshStandardMaterial());
  mesh.name = 'CLAY_TRIM';
  src.add(mesh);
  const box = (object: THREE.Object3D) => new THREE.Box3().setFromObject(object, true);
  for (const width of [0.75, 1.25]) {
    const props = fittedProperties(zone.properties!, { ...initial, width, depth: 2 - width });
    const { clone, ownedGeometries } = prepareBuildingOnlyScene(src, initial.rule.revision, props);
    const fitted = box(clone);
    expect(fitted.getSize(new THREE.Vector3()).x).toBeCloseTo(0.91, 5);
    expect(fitted.getSize(new THREE.Vector3()).z).toBeCloseTo(0.055, 5);
    expect(fitted.getCenter(new THREE.Vector3()).z).toBeCloseTo(4.275 + (9 * (1 - width)) / 2);
    expect(box(src).getCenter(new THREE.Vector3()).x).toBeCloseTo(-6.6);
    ownedGeometries.forEach((g) => g.dispose());
  }
});

function building(id: string) {
  const asset = placeAsset(id);
  const zone = {
    id,
    project_id: 'project',
    updated_at: '2026-12-11T12:00:00Z',
    zone_type: 'building',
    coordinates: rectangleAt([-114, 51], asset.width, asset.depth, 37),
    properties: placementProperties(asset),
  } as SiteZone;
  return { asset, zone };
}

it.each(rules.filter((r) => r.width && r.depth))(
  'exposes both independent controls and reopens the edited $asset',
  (rule) => {
    const { asset, zone } = building(rule.asset);
    const panel = (z: SiteZone) => (
      <ReshapePanel
        zone={z}
        disabled={false}
        onUpdateDesign={vi.fn()}
        onReshape={vi.fn()}
        onDelete={vi.fn()}
        onMore={vi.fn()}
        onClose={vi.fn()}
        onDuplicate={vi.fn()}
      />
    );
    const ui = render(panel(zone));
    const width = () => screen.getByLabelText('Width (%)');
    const depth = () => screen.getByLabelText('Depth (%)');
    expect(width()).toHaveValue('100');
    expect(depth()).toHaveValue('100');
    fireEvent.change(width(), { target: { value: '125' } });
    expect(depth()).toHaveValue('100');
    fireEvent.change(depth(), { target: { value: '75' } });
    expect(screen.getByText('Apply dimensions')).toBeEnabled();
    const properties = fittedProperties(zone.properties!, {
      ...editableFit(asset, zone.properties!)!,
      width: 1.25,
      depth: 0.75,
    });
    const saved = JSON.parse(
      JSON.stringify({ ...zone, properties, coordinates: fitCoordinates(zone, properties) }),
    );
    ui.rerender(panel(saved));
    expect(width()).toHaveValue('125');
    expect(depth()).toHaveValue('75');
    expect(screen.getByText('Apply dimensions')).toBeDisabled();
    fireEvent.click(screen.getByText('Original size'));
    expect(width()).toHaveValue('100');
    expect(depth()).toHaveValue('100');
  },
);

it('edits the townhouse in the popup, reopens on the same axes and resets without drift', () => {
  const { asset, zone } = building('validation_contemporary_townhouse_timber_screen');
  const save = vi.fn();
  const panel = (z: SiteZone) => (
    <ReshapePanel
      zone={z}
      disabled={false}
      onUpdateDesign={save}
      onReshape={vi.fn()}
      onDelete={vi.fn()}
      onMore={vi.fn()}
      onClose={vi.fn()}
      onDuplicate={vi.fn()}
    />
  );
  const ui = render(panel(zone));
  const facts = () => screen.getByRole('region', { name: 'Planning information' });
  const original = facts().textContent;
  fireEvent.change(screen.getByLabelText('Width (%)'), { target: { value: '125' } });
  expect(facts()).toHaveTextContent('Preview');
  const wider = facts().textContent;
  fireEvent.change(screen.getByLabelText('Depth (%)'), { target: { value: '75' } });
  expect(facts().textContent).not.toBe(wider);
  fireEvent.change(screen.getByLabelText('Storeys'), { target: { value: '6' } });
  expect(facts()).toHaveTextContent('6 storeys · 19.33 m high');
  expect(facts()).toHaveTextContent('1,151 m²');
  expect(save).not.toHaveBeenCalled();
  expect(zone.properties?.building_fit).toBeUndefined();
  fireEvent.click(screen.getByText('Apply dimensions'));
  const props = save.mock.calls[0][0];
  const saved: SiteZone = JSON.parse(
    JSON.stringify({ ...zone, properties: props, coordinates: fitCoordinates(zone, props) }),
  );
  const dimensions = rectangleDimensions(saved.coordinates);
  expect(dimensions.degrees).toBeCloseTo(37);
  expect(dimensions.width).toBeCloseTo(17.6);
  expect(dimensions.depth).toBeCloseTo(14);
  expect(assetForZone(saved)?.id).toBe(asset.id);
  ui.rerender(panel(saved));
  const info = within(screen.getByRole('region', { name: 'Planning information' }));
  expect(info.getByText(/6 storeys.*19\.33 m high/)).toBeVisible();
  expect(info.getByText(/1 modelled dwelling/i)).toBeVisible();
  expect(info.getByText('Estimated gross floor area').nextElementSibling).toHaveTextContent('1,151 m²');
  expect(JSON.stringify(reportSelections([saved], [], []))).toContain('6 storeys');
  expect(facts()).not.toHaveTextContent('Preview');
  fireEvent.click(screen.getByText('Original size'));
  expect(facts().textContent?.replace('Preview', '')).toEqual(original);
  fireEvent.click(screen.getByText('Apply dimensions'));
  const reset = save.mock.calls[1][0];
  expect(reset.building_fit).toBeUndefined();
  expect(rectangleDimensions(fitCoordinates(saved, reset)!).width).toBeCloseTo(asset.width);
  expect(reset.floors).toBe(5);
});

it('uses the same design for the assembly request and revised planning facts', () => {
  const { asset, zone } = building('clay_affordable_aspen_original');
  const fit = { ...editableFit(asset, zone.properties!)!, width: 1.25, depth: 0.75, floors: 6 };
  const properties = fittedProperties(zone.properties!, fit);
  const resized = { ...zone, properties, coordinates: fitCoordinates(zone, properties)! };
  const request = buildPlanRequestForItem(deriveItems([resized])[0]);
  expect(request.building_fit).toEqual({ version: 1, width: 1.25, depth: 0.75 });
  expect(request.target_floors).toBe(6);
  expect(request.target_width_m).toBeCloseTo(30.4, 1);
  expect(request.target_height_m).toBeCloseTo(20.35);
  const facts = JSON.stringify(buildingPlanningFacts(resized, asset));
  expect(facts).toMatch(/23 estimated dwellings/);
  expect(facts).toMatch(/1,755 m²/);
  expect(facts).not.toMatch(/12 modelled/);
  expect(readFit({ ...properties, floors: 7 })).toBeUndefined();
  expect(readFit({ ...properties, pick_place_model_revision: 'other' })).toBeUndefined();
  expect(readFit({ ...properties, building_fit: { version: 1, width: 1.3, depth: 1 } })).toBeUndefined();
});

it('preserves an existing authored condo storey choice when resizing its podium', () => {
  const { asset, zone } = building('claude_trial_brick_podium_condo_tower');
  const props = {
    ...zone.properties,
    floors: 20,
    floor_count: 20,
    height: 71.1,
    height_m: 71.1,
    development_height_override_m: 71.1,
  };
  const initial = editableFit(asset, props)!;
  expect(initial.floors).toBe(20);
  const changed = fittedProperties(props, { ...initial, width: 1.25 });
  expect(readFit(changed)?.floors).toBe(20);
  expect(changed.height_m).toBeCloseTo(71.1);
  expect(changed.development_height_override_m).toBeUndefined();
});

it('keeps the original source unmodified while changing independent axes on the same scene', () => {
  const { asset, zone } = building('clay_affordable_aspen_original');
  const fit = { ...editableFit(asset, zone.properties!)!, width: 1.25, depth: 0.75, floors: 6 };
  const src = new THREE.Group();
  const slab = new THREE.BoxGeometry(24, fit.rule.height, 13).translate(0, fit.rule.height / 2, 0);
  const mesh = new THREE.Mesh(slab, new THREE.MeshStandardMaterial());
  mesh.name = 'CLAY_WALL';
  src.add(mesh);
  const url = '/api/v1/files/library/rlasm-architectural-clay/' + fit.rule.revision + '.glb';
  const p = fittedProperties(zone.properties!, fit);
  const { clone, ownedGeometries } = prepareBuildingOnlyScene(src, url, p);
  const size = (group: THREE.Object3D) => new THREE.Box3().setFromObject(group, true).getSize(new THREE.Vector3());
  expect(size(clone).x).toBeCloseTo(30);
  expect(size(clone).z).toBeCloseTo(9.75);
  expect(size(clone).y).toBeCloseTo(20.35);
  expect(ownedGeometries).toHaveLength(1);
  ownedGeometries.forEach((g) => g.dispose());
  expect(size(src).x).toBeCloseTo(24);
  expect(size(prepareBuildingOnlyScene(src, '/unrelated.glb', p).clone).z).toBeCloseTo(13);
});

it.each(rules)(
  'changes the height on a private clone of $asset and leaves the original buffers intact',
  (rule) => {
    const src = new THREE.Group();
    const slab = new THREE.BoxGeometry(1, rule.height, 1).translate(0, rule.height / 2, 0);
    const mesh = new THREE.Mesh(slab, new THREE.MeshStandardMaterial());
    mesh.name = 'CLAY_WALL';
    src.add(mesh);
    const fit = { rule, width: 1, depth: 1, floors: rule.max };
    const p = fittedProperties(
      {
        pick_place_asset: rule.asset,
        pick_place_model_revision: rule.revision,
        development_selected_variant_id: rule.variant,
        building_geometry_basis: 'placement_plot',
      },
      fit,
    );
    const { clone, ownedGeometries } = prepareBuildingOnlyScene(src, rule.revision, p);
    const size = (x: THREE.Object3D) => new THREE.Box3().setFromObject(x, true).getSize(new THREE.Vector3());
    expect(size(src).y).toBeCloseTo(rule.height);
    expect(size(clone).y).toBeCloseTo(fitHeight(fit));
    expect(ownedGeometries).not.toContain(slab);
    ownedGeometries.forEach((g) => g.dispose());
  },
);
