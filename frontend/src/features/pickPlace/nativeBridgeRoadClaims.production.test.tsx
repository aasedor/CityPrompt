import '@testing-library/jest-dom/vitest';
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { SiteZone } from '@/types';

vi.stubEnv('DEV', false); vi.stubEnv('MODE', 'production');
const { StreetRoutePanel } = await import('./StreetRoutePanel');
const { MODULAR_BRIDGE_ASSETS } = await import('./assetRegistry');
afterAll(() => vi.unstubAllEnvs());
afterEach(cleanup);

it.each(['brick_arch_viaduct_route_v1', 'rail_through_truss_route_v1'])(
  'shows the elevated concept and unsupported access limits when reshaping %s', variant => {
    const asset = MODULAR_BRIDGE_ASSETS.find(item => item.id === variant);
    expect(asset).toBeDefined();
    const zone = {id:'bridge', project_id:'test', zone_type:'road',
      coordinates:[[-114,51],[-114,51.001]], properties:asset?.properties,
      color:'#aaa',sort_order:0,created_at:'now',updated_at:'now'} as SiteZone;
    render(<StreetRoutePanel zone={zone} disabled={false} onReshape={vi.fn()}
      onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()} onPublicConnection={vi.fn()} />);
    expect(screen.getByText(/elevated concept span/i).textContent).toMatch(/pedestrian walking access.*unsupported/i);
    expect(screen.getByText(/elevated concept span/i).textContent).toMatch(/road\/rail junctions.*unsupported/i);
    expect(screen.queryByRole('checkbox', {name:'Connect to a public road'})).toBeNull();
    expect(screen.getByRole('button', {name:'Add bend point'})).toBeDisabled();
  });

it('adds approaches to the original saved road bridge in place and exposes the proposed bank controls', () => {
  const asset = MODULAR_BRIDGE_ASSETS.find(item => item.id === 'steel_truss_road_bridge_route_v1')!;
  const line = [[-113.90963604837157, 51.060636831641936], [-113.90909631958593, 51.060636845494095]];
  const zone = { id: 'cff3d9b1-c377-4fc4-877f-d2086dc8c827', zone_type: 'road',
    coordinates: [], properties: { ...asset.properties, plan_centerline: line, bridge_ground_approaches: false } } as unknown as SiteZone;
  const save = vi.fn();
  render(<StreetRoutePanel zone={zone} disabled={false} onReshape={vi.fn()} onUpdateDesign={save}
    onClose={vi.fn()} onDelete={vi.fn()} onMore={vi.fn()}/>);
  fireEvent.change(screen.getByLabelText('End bank height (m)'), { target: { value: '4.9' } });
  fireEvent.change(screen.getByLabelText('Approach street class'), { target: { value: 'arterial_60' } });
  fireEvent.click(screen.getByRole('button', {name: 'Add bridge approaches'}));
  const [{ coordinates, properties }] = save.mock.calls[0];
  expect(coordinates).toHaveLength(8);
  expect(properties).toMatchObject({ plan_centerline: line, plan_route_controls: line, bridge_ground_approaches: true,
    bridge_bank_offsets_m: [0, 4.9], bridge_approach_road_class: 'arterial_60' });
});
