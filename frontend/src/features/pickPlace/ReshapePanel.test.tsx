import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi, afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import { reshapeParkOutline, parkOutlineDimensions } from './parkOutline';
import type { SiteZone } from '@/types';
import { ReshapePanel } from './ReshapePanel';
import { rectangleAt, rectangleDimensions } from './geometry';
import { snapPlacement } from './snapPlacement';
import { placeAsset, placementProperties } from './catalogue';
import release from '@/data/publicRealmRelease20261023.json';
vi.mock('./publicRealmRelease', async () => {
 const actual=await vi.importActual<typeof import('./publicRealmRelease')>('./publicRealmRelease');
 const assets=actual.publicRealmReleaseRows(true).map(row=>row.asset);
 return {...actual,PUBLIC_REALM_RELEASE_ASSETS:assets,PUBLIC_REALM_RELEASE_SAVED_ASSETS:assets};
});
afterEach(cleanup);

it('shows the selected timber townhouse and its mapped district screening below the editing tools', () => {
  const asset = placeAsset('validation_contemporary_townhouse_timber_screen');
  const zone = { id: 'townhouse', zone_type: 'building', properties: placementProperties(asset),
    coordinates: rectangleAt([-114, 51], asset.width, asset.depth, 32) } as SiteZone;
  render(<ReshapePanel zone={zone} disabled={false} onReshape={vi.fn()} onClose={vi.fn()}
    onDelete={vi.fn()} onDuplicate={vi.fn()} onMore={vi.fn()} district={{
      id: 'mapped', label: 'R-CG', source: 'Existing City zoning', district: {designation: 'R-CG', code: 'R-CG'},
    }} />);

  const panel = screen.getByRole('region', { name: 'Planning information' });
  const info = within(panel);
  const more = screen.getByRole('button', { name: 'More settings' });
  expect(more.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(info.getByText(/1 modelled dwelling/i)).toBeVisible();
  expect(info.getByText(/5 storeys.*16\.48 m high/)).toBeVisible();
  expect(info.getByText('Estimated gross floor area').nextElementSibling).toHaveTextContent('1,010 m²');
  expect(info.getByText(/R-CG.*above.*10 m/i)).toBeVisible();
  const details = info.getByText('Planning details').closest('details');
  expect(details?.open).toBe(false);
  expect(info.getByText('2.31 on 437 m²')).not.toBeVisible();
});

it('updates tower estimates for a supported authored assembly and withholds unverified edits', () => {
  const asset = placeAsset('clay_vancouver_balcony_podium_tower');
  const zone = { id: 'tower', zone_type: 'building', properties: placementProperties(asset),
    coordinates: rectangleAt([-114, 51], asset.width, asset.depth) } as SiteZone;
  const panel = (selection: SiteZone) => <ReshapePanel zone={selection} disabled={false}
    onReshape={vi.fn()} onClose={vi.fn()} onDelete={vi.fn()} onDuplicate={vi.fn()} onMore={vi.fn()} />;
  const view = render(panel(zone));
  const info = () => within(screen.getByRole('region', { name: 'Planning information' }));
  expect(info().getByText(/93–165 estimated dwellings/)).toBeVisible();

  view.rerender(panel({ ...zone, properties: { ...zone.properties, floors: 40, floor_count: 40,
    height:135.6, height_m: 135.6, development_height_override_m: 135.6 } }));
  expect(info().getByText(/265–470 estimated dwellings/)).toBeVisible();
  expect(info().getByText(/35,572 m²/)).toBeVisible();
  view.rerender(panel({ ...zone, properties: { ...zone.properties, floors: 40, floor_count: 40,
    height_m: 135.6, development_height_override_m: 135.6 } }));
  expect(info().getByText(/40 storeys.*135\.6 m/)).toBeVisible();
  expect(info().queryByText(/estimated dwellings|gross floor area|reference lot/i)).not.toBeInTheDocument();
});


it('only shows the amenities that fit the current neighbourhood park outline', () => {
  const asset = placeAsset('neighbourhood_park');
  const zone = { id: 'park', zone_type: 'green_space', properties: placementProperties(asset),
    coordinates: rectangleAt([-114, 51], 70, 60, 0) } as SiteZone;
  const panel = (selection: SiteZone) => <ReshapePanel zone={selection} disabled={false}
    onReshape={vi.fn()} onClose={vi.fn()} onDelete={vi.fn()} onDuplicate={vi.fn()} onMore={vi.fn()} />;
  const view = render(panel(zone));
  const info = () => within(screen.getByRole('region', { name: 'Planning information' }));
  // The design grid is approximate. The report measures the resulting polygons
  // in local UTM at 4,206.997 m² and 420.700 m² respectively.
  expect(info().getByText(/4,207 m²/)).toBeVisible();
  expect(info().getByText(/play equipment/i)).toBeVisible();

  view.rerender(panel({ ...zone, coordinates: rectangleAt([-114, 51], 12, 35, 0) }));
  expect(info().getByText(/421 m²/)).toBeVisible();
  expect(info().queryByText(/play equipment/i)).not.toBeInTheDocument();
});

it('keeps numeric rotations centred and moves exact beside the Anderson sidewalk', () => {
  const center = [-114.07376960411017, 50.95320403323563];
  const metresEast = 111_320 * Math.cos(center[1] * Math.PI / 180);
  const point = (east: number, north: number) => [center[0] + east / metresEast, center[1] + north / 111_320];
  const asset = placeAsset('clay_maple_porch_sage');
  const home = { id: 'home', zone_type: 'building', properties: placementProperties(asset),
    coordinates: rectangleAt(center, 14.6, 7.5, -162.78894) } as SiteZone;
  // Constructed sidewalk edges in the saved project, measured in metres from the house centre.
  const street = { id: 'street', zone_type: 'road', properties: {},
    coordinates: [point(-7.3637, -5.7328), point(94.1106, -5.7326), point(94.1107, -25.1326), point(-7.3636, -25.1328)] } as SiteZone;
  const site = { id: 'site', zone_type: 'site_boundary', properties: {}, coordinates: rectangleAt(center, 140, 90) } as SiteZone;
  const zones = [site, home, street];
  const rotated = rectangleAt(center, 14.6, 7.5, -174);
  const freehand = snapPlacement(rotated, zones, site, home.id, home.properties, home.zone_type);
  expect(freehand.snapped).toBe(true);
  expect((rectangleDimensions(freehand.coordinates).center[1] - center[1]) * 111_320).toBeCloseTo(-1.245, 2);

  let saved = home.coordinates;
  const onReshape = (coordinates: number[][], mode?: 'exact') => {
    const result = snapPlacement(coordinates, zones, site, home.id, home.properties, home.zone_type, mode);
    if (result.problem) return false;
    saved = result.coordinates;
    return true;
  };
  const panel = () => <ReshapePanel zone={{...home, coordinates: saved}} disabled={false} onReshape={onReshape}
    onClose={vi.fn()} onDelete={vi.fn()} onDuplicate={vi.fn()} onMore={vi.fn()} />;
  const view = render(panel());
  fireEvent.change(screen.getByLabelText('Rotation (degrees)'), {target: {value: '-174'}});
  fireEvent.click(screen.getByRole('button', {name: 'Apply shape'}));
  const rotation = rectangleDimensions(saved);
  expect(rotation.degrees).toBeCloseTo(-174, 5);
  expect(rotation.center[0]).toBeCloseTo(center[0], 9);
  expect(rotation.center[1]).toBeCloseTo(center[1], 9);

  view.rerender(panel());
  fireEvent.change(screen.getByLabelText('Move east (m)'), {target: {value: '2.5'}});
  fireEvent.change(screen.getByLabelText('Move north (m)'), {target: {value: '-1.2'}});
  fireEvent.click(screen.getByRole('button', {name: 'Move'}));
  const moved = rectangleDimensions(saved);
  expect((moved.center[0] - center[0]) * metresEast).toBeCloseTo(2.5, 4);
  expect((moved.center[1] - center[1]) * 111_320).toBeCloseTo(-1.2, 4);
  expect(moved.degrees).toBeCloseTo(-174, 4);

  const accepted = saved;
  view.rerender(panel());
  fireEvent.change(screen.getByLabelText('Move north (m)'), {target: {value: '-9'}});
  fireEvent.click(screen.getByRole('button', {name: 'Move'}));
  expect(saved).toBe(accepted);
  fireEvent.change(screen.getByLabelText('Move east (m)'), {target: {value: '200'}});
  fireEvent.click(screen.getByRole('button', {name: 'Move'}));
  expect(saved).toBe(accepted);
});

it('changes the tower model through dimension controls and preserves precise rotation', () => {
  const asset = placeAsset('claude_trial_brick_podium_condo_tower');
  const zone = {id:'tower', zone_type:'building', properties:placementProperties(asset),
    coordinates:rectangleAt([-114,51],asset.width + 0.04,asset.depth + 0.04)} as SiteZone;
  const onReshape = vi.fn();
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={onReshape}
    onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()} onUpdateDesign={vi.fn()}/>);
  expect(screen.queryByLabelText('Plot width (m)')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Plot depth (m)')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Width (%)')).toBeEnabled();
  expect(screen.getByLabelText('Depth (%)')).toBeEnabled();
  expect(screen.getByLabelText('Storeys')).toBeEnabled();
  fireEvent.change(screen.getByLabelText('Rotation (degrees)'), {target:{value:'5'}});
  fireEvent.click(screen.getByRole('button',{name:'Apply rotation'}));
  const actual = rectangleDimensions(onReshape.mock.calls[0][0]);
  expect(actual.width).toBeCloseTo(asset.width + 0.04,5);
  expect(actual.depth).toBeCloseTo(asset.depth + 0.04,5);
});

it('keeps a flexible park recognisable without offering an incompatible fixed layout', () => {
  const asset = placeAsset('flexible_pocket_park_v1');
  const close = vi.fn();
  // Shape-first drawing previously saved the programme without its picker ID.
  const zone = {id:'flexible', zone_type:'green_space', properties:{...asset.properties},
    coordinates:rectangleAt([-114,51],36,30)} as SiteZone;
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={vi.fn()}
    onClose={close} onDelete={vi.fn()} onMore={vi.fn()} onUpdateParkLayout={vi.fn()}/>);
  expect(screen.getByRole('heading',{name:/Flexible Pocket Park/i})).toBeTruthy();
  expect(screen.queryByRole('combobox',{name:'Park layout'})).toBeNull();
  const info = screen.getByRole('region', {name:'Planning information'});
  expect(info).toHaveTextContent('36 × 30 m bounds');
  fireEvent.change(screen.getByLabelText('Park width'), {target:{value:'35'}});
  expect(info).toHaveTextContent('Preview');
  expect(info).toHaveTextContent('35 × 30 m bounds');
  fireEvent.change(screen.getByLabelText('Park depth'), {target:{value:'25'}});
  expect(info).toHaveTextContent('35 × 25 m bounds');
  fireEvent.keyDown(screen.getByLabelText('Park depth'), {key:'Escape'});
  expect(close).toHaveBeenCalledOnce();
  fireEvent.change(screen.getByLabelText('Plot width (m)'), {target:{value:'0'}});
  expect(info).not.toHaveTextContent('Preview');
  expect(info).toHaveTextContent('36 × 30 m bounds');
  expect(screen.getByLabelText('Plot width (m)')).toBeEnabled();
});

it('keeps fixed native building dimensions read-only while allowing rotation', () => {
  const asset = placeAsset('claude_trial_cmu_dock_warehouse');
  const coordinates = rectangleAt([-114, 51], asset.width, asset.depth, 17);
  const zone = { id: 'fixed-warehouse', zone_type: 'building', properties: placementProperties(asset), coordinates } as SiteZone;
  const onReshape = vi.fn();
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={onReshape}
    onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()} />);
  expect(screen.queryByLabelText('Plot width (m)')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Plot depth (m)')).not.toBeInTheDocument();
  expect(screen.queryByText(/Use a corner to reshape/)).toBeNull();
  fireEvent.change(screen.getByLabelText('Rotation (degrees)'), { target: { value: '47' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply shape' }));
  const result = rectangleDimensions(onReshape.mock.calls[0][0]);
  expect(result.width).toBeCloseTo(asset.width, 3);
  expect(result.depth).toBeCloseTo(asset.depth, 3);
  expect(result.degrees).toBeCloseTo(47, 3);
});

it('repairs an old oversized new-batch plot explicitly and duplicates at snug dimensions',()=>{
  const asset=placeAsset('claude_trial_old_montreal_limestone_commercial');
  const coordinates=rectangleAt([-114,51],150,150,27);
  const zone={id:'oversized',zone_type:'building',properties:placementProperties(asset),coordinates} as SiteZone;
  const onReshape=vi.fn(),onDuplicate=vi.fn();
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={onDuplicate} onReshape={onReshape}
    onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()}/>);
  expect(onReshape).not.toHaveBeenCalled(); // Never silently relocate saved projects.
  fireEvent.click(screen.getByRole('button',{name:'Fit footprint to building'}));
  const fitted=rectangleDimensions(onReshape.mock.calls[0][0]);
  expect(fitted.width).toBeCloseTo(asset.width,3);expect(fitted.depth).toBeCloseTo(asset.depth,3);
  expect(fitted.degrees).toBeCloseTo(27,2);expect(fitted.center).toEqual(rectangleDimensions(coordinates).center);
  fireEvent.click(screen.getByRole('button',{name:'Place another'}));
  expect(onDuplicate.mock.calls[0].slice(0,3)).toEqual([asset.id,asset.width,asset.depth]);
});

it('shows move and rotation instructions without unsupported native-house plot controls', () => {
  const asset=placeAsset('infill_home');
  const zone={id:'infill',zone_type:'building',properties:placementProperties(asset),coordinates:rectangleAt([-114,51],12,16)} as SiteZone;
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={vi.fn()} onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()}/>);
  expect(screen.getByText(/Fixed native footprint: move and rotate only/)).toBeInTheDocument();
  expect(screen.queryByLabelText('Plot width (m)')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Plot depth (m)')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Rotation (degrees)')).toBeEnabled();
  expect(screen.queryByText(/Drag the object to move it/)).toBeNull();
});

it('keeps Vancouver storey controls while hiding unsupported plot resizing', () => {
  const asset = placeAsset('clay_vancouver_balcony_podium_tower');
  const zone = { id: 'vancouver', zone_type: 'building', properties: placementProperties(asset),
    coordinates: rectangleAt([-114, 51], asset.width, asset.depth) } as SiteZone;
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={vi.fn()}
    onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()} onUpdateDesign={vi.fn()} />);
  expect(screen.queryByText(/Fixed native footprint: move and rotate only/)).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Plot width (m)')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Plot depth (m)')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Storeys'), {target:{value:'40'}});
  const info = screen.getByRole('region', {name:'Planning information'});
  expect(info).toHaveTextContent('Preview');
  expect(info).toHaveTextContent('265–470 estimated dwellings');
});

it('keeps the reviewed building footprint slider available independently of plot resizing', () => {
  const asset = placeAsset('trial_postwar_bungalow');
  const zone = { id: 'bungalow', zone_type: 'building', properties: placementProperties(asset),
    coordinates: rectangleAt([-114, 51], asset.width, asset.depth) } as SiteZone;
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={vi.fn()}
    onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()} onUpdateDesign={vi.fn()} />);
  expect(screen.queryByLabelText('Plot width (m)')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Plot depth (m)')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Building footprint (%)')).toBeEnabled();
  fireEvent.change(screen.getByLabelText('Building footprint (%)'), { target: { value: '95' } });
  expect(screen.getByLabelText('Building footprint (%)')).toHaveValue('95');
  expect(screen.getByRole('region',{name:'Planning information'})).toHaveTextContent('Preview');
});

it('rotates a 40-storey Vancouver tower without changing its plot size or height contract', () => {
  const asset = placeAsset('clay_vancouver_balcony_podium_tower');
  const properties = { ...placementProperties(asset), floors: 40, floor_count: 40,
    height: 135.6, height_m: 135.6, development_height_override_m: 135.6 };
  const zone = { id: 'vancouver', project_id: 'project', zone_type: 'building', properties,
    coordinates: rectangleAt([-114, 51], asset.width, asset.depth), name: 'Vancouver tower',
    color: '#fff', sort_order: 0, created_at: 'now', updated_at: 'now' } as SiteZone;
  const onReshape = vi.fn();
  const onUpdateDesign = vi.fn();
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={onReshape}
    onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()} onUpdateDesign={onUpdateDesign} />);
  expect(screen.getByLabelText('Storeys')).toHaveValue(40);
  expect(screen.queryByLabelText('Plot width (m)')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Plot depth (m)')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Rotation (degrees)'), { target: { value: '15' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply shape' }));
  expect(onReshape).toHaveBeenCalledOnce();
  const result = rectangleDimensions(onReshape.mock.calls[0][0]);
  expect(result.width).toBeCloseTo(asset.width, 5);
  expect(result.depth).toBeCloseTo(asset.depth, 5);
  expect(result.degrees).toBeCloseTo(15, 5);
  expect(onUpdateDesign).not.toHaveBeenCalled();
  expect(properties).toMatchObject({ floors: 40, floor_count: 40, height_m: 135.6,
    development_height_override_m: 135.6 });
});

it('preserves an irregular adaptive park footprint when no native layout is bound', () => {
  const asset = placeAsset('native-park:urban_pocket_park_v0--native-v1');
  const onReshape = vi.fn();
  const coordinates = reshapeParkOutline(rectangleAt([-114, 51], 40, 40), 40, 40, 0, 'l_shape');
  const zone = { id: 'pocket-park', zone_type: 'green_space', properties: placementProperties(asset), coordinates } as SiteZone;
  expect(zone.properties?.green_space_native_layout).toBeUndefined();
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={onReshape} onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Plot width (m)'), { target: { value: '50' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply shape' }));
  const result = parkOutlineDimensions(onReshape.mock.calls[0][0]);
  expect(result.width).toBeCloseTo(50, 2);
  expect(result.normalized).toHaveLength(6);
  result.normalized.forEach((p, i) => p.forEach((v, axis) => expect(v).toBeCloseTo(parkOutlineDimensions(coordinates).normalized[i][axis], 5)));
});

it('offers native park parcel resizing without arbitrary outline changes and retains exact rotation', () => {
  const asset = placeAsset('native-park:urban_pocket_park_v0--native-v1');
  const coordinates = rectangleAt([-114, 51], 40.04, 40.04);
  const zone = { id: 'native-park', zone_type: 'green_space',
    properties: placementProperties(asset, undefined, coordinates), coordinates } as SiteZone;
  expect(zone.properties?.green_space_native_layout).toBeDefined();
  const onReshape = vi.fn();
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={onReshape}
    onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()} />);
  expect(screen.getByLabelText('Plot width (m)')).toBeEnabled();
  expect(screen.getByLabelText('Plot depth (m)')).toBeEnabled();
  expect(screen.queryByLabelText('Park outline')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Add outline point' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Rotation (degrees)'), { target: { value: '10' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply shape' }));
  const result = parkOutlineDimensions(onReshape.mock.calls[0][0]);
  // Local longitude/latitude projection changes by sub-millimetres on rotation;
  // the visible one-decimal controls must still never round away this 4 cm.
  expect(result.width).toBeCloseTo(40.04, 3);
  expect(result.depth).toBeCloseTo(40.04, 3);
});

it('states that a rejected building rotation was not saved', () => {
  const asset = placeAsset('validation_brewery_crystal_brewhouse');
  const zone = { id: 'brewhouse', zone_type: 'building', properties: placementProperties(asset),
    coordinates: rectangleAt([-114, 51], 52, 68) } as SiteZone;
  const onReshape = vi.fn(() => false);
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={onReshape}
    onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Rotation (degrees)'), { target: { value: '10' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply shape' }));
  expect(onReshape).toHaveBeenCalledOnce();
  expect(screen.getByRole('alert').textContent).toMatch(/Shape not saved.*existing plot is unchanged/);
});

it('duplicates a minimum-size park without floating-point tails or under-minimum input', () => {
  const asset = placeAsset('validation_basketball_court_v1');
  const onDuplicate = vi.fn();
  const zone = { id: 'test', zone_type: 'green_space',
    coordinates: rectangleAt([-114.126, 51.017], 52, 39, 5),
    properties: placementProperties(asset) } as SiteZone;
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={onDuplicate}
    onReshape={vi.fn()} onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Place another' }));
  expect(onDuplicate).toHaveBeenCalledWith(asset.id, 52, 39, 5);
});

it('keeps a nonrectangular park when a student changes its dimensions', () => {
  const asset=placeAsset('neighbourhood_park'), onReshape=vi.fn();
  const zone={id:'irregular',zone_type:'green_space',properties:placementProperties(asset),
    coordinates:reshapeParkOutline(rectangleAt([-114.13,51.01],90,80),90,80,0,'l_shape')} as SiteZone;
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={onReshape} onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()}/>);
  fireEvent.change(screen.getByLabelText('Plot width (m)'),{target:{value:'105'}});
  fireEvent.click(screen.getByRole('button',{name:'Apply shape'}));
  expect(onReshape.mock.calls[0][0]).toHaveLength(6);
  expect(parkOutlineDimensions(onReshape.mock.calls[0][0]).width).toBeCloseTo(105,2);
  fireEvent.click(screen.getByRole('button',{name:'Add outline point'}));
  expect(onReshape.mock.calls[1][0]).toHaveLength(7);
});

it('rotates a fixed model without rounding away its saved fractional footprint', () => {
  const asset = placeAsset('validation_brewery_crystal_brewhouse');
  const zone = { id: 'fixed-fractional', zone_type: 'building', properties: placementProperties(asset),
    coordinates: rectangleAt([-114, 51], asset.width + 0.04, asset.depth + 0.04) } as SiteZone;
  const onReshape = vi.fn();
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={onReshape}
    onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()} />);
  expect(screen.queryByLabelText('Plot width (m)')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Plot depth (m)')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Rotation (degrees)'), { target: { value: '5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply shape' }));
  const actual = rectangleDimensions(onReshape.mock.calls[0][0]);
  expect(actual.width).toBeCloseTo(asset.width + 0.04, 5);
  expect(actual.depth).toBeCloseTo(asset.depth + 0.04, 5);
});


it('withholds terrace controls from fixed park and street scenes while retaining ordinary buildings', () => {
 for (const zoneType of ['green_space','road']) {
  const row=release.models.find(row=>(row.status==='ready'||row.status==='runtime_trial')&&row.asset.zoneType===zoneType)!;
  const asset=placeAsset(row.asset.id);
  const zone={id:'fixed-'+zoneType,zone_type:zoneType,properties:placementProperties(asset),coordinates:rectangleAt([-114,51],asset.width,asset.depth)} as SiteZone;
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={vi.fn()} onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()} onTerrace={vi.fn()}/>);
  expect(screen.queryByRole('button',{name:'Terrace & path'})).toBeNull();cleanup();
 }
 const asset=placeAsset('infill_home');
 const zone={id:'house',zone_type:'building',properties:placementProperties(asset),coordinates:rectangleAt([-114,51],12,16)} as SiteZone;
 render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={vi.fn()} onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()} onTerrace={vi.fn()}/>);
 expect(screen.getByRole('button',{name:'Terrace & path'})).toBeTruthy();
});

it('moves an object by an exact distance without changing its size or rotation (D9)', () => {
  const asset = placeAsset('claude_trial_brick_podium_condo_tower');
  const coordinates = rectangleAt([-114,51],asset.width,asset.depth,33);
  const zone = {id:'tower', zone_type:'building', properties:placementProperties(asset), coordinates} as SiteZone;
  const onReshape = vi.fn();
  render(<ReshapePanel zone={zone} disabled={false} onDuplicate={vi.fn()} onReshape={onReshape}
    onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()} />);
  const move = screen.getByRole('button',{name:'Move'});
  expect(move).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Move east (m)'), {target:{value:'12.5'}});
  fireEvent.change(screen.getByLabelText('Move north (m)'), {target:{value:'-4'}});
  fireEvent.click(move);
  const before = rectangleDimensions(coordinates), after = rectangleDimensions(onReshape.mock.calls[0][0]);
  expect(after.degrees).toBeCloseTo(before.degrees, 3);
  expect(after.width).toBeCloseTo(before.width, 4);
  expect(after.depth).toBeCloseTo(before.depth, 4);
  const east = (after.center[0]-before.center[0]) * 111_320 * Math.cos(51*Math.PI/180);
  const north = (after.center[1]-before.center[1]) * 111_320;
  expect(east).toBeCloseTo(12.5, 0);
  expect(north).toBeCloseTo(-4, 0);
});
