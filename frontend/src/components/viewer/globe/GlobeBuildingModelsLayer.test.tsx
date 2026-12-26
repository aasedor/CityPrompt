import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import type { Building, SiteZone } from '@/types';
import { METERS_PER_DEG_LAT, metersPerDegLon } from '../mapEngine/geoUtils';

const state = vi.hoisted(() => ({
  status: 'sampling', height: 100, slope: 0,
  available: vi.fn(async (_url: string) => false),
  loadedAsset: vi.fn<(url: string) => void>(),
}));
vi.mock('./SharedSiteGroundProvider', () => ({ useSharedSiteGround: () => ({
  status: state.status, snapshot: null, revision: `${state.status}:${state.height}`,
  contains: () => true, heightAt: (lng: number) => state.status === 'ready'
    ? state.height + (lng + 114) * 111320 * Math.cos(51 * Math.PI / 180) * state.slope : null,
}) }));
vi.mock('@react-three/fiber', async () => {
  const three = await import('three');
  const renderer = { gl: { capabilities: { getMaxAnisotropy: () => 1 } }, camera: { position: new three.Vector3() } };
  return { useFrame: () => {}, useThree: (select: (value: unknown) => unknown) => select(renderer) };
});
vi.mock('@react-three/drei', async () => {
  const three = await import('three');
  const scene = new three.Group();
  scene.add(new three.Mesh(new three.BoxGeometry(10, 8, 12), new three.MeshStandardMaterial()));
  return { useGLTF: (url: string) => { state.loadedAsset(url); return { scene }; } };
});
vi.mock('3d-tiles-renderer/r3f', async () => {
  const react = await import('react');
  return { TilesRendererContext: react.createContext(null),
    EastNorthUpFrame: ({ height, children }: { height: number; children: ReactElement[] }) => {
      const data = children[0].props.userData;
      return <div data-testid="model-frame" data-height={height} data-ready={data.captureReadyBuildingId}
        data-identity={JSON.stringify(data)} />;
    } };
});
vi.mock('./GlobeZoneLayer', () => ({ raycastTerrainHeightAtLatLng: vi.fn() }));
vi.mock('./modelAssetAvailability', () => ({ modelAssetAvailable: state.available }));
vi.mock('@/services/api', () => ({ resolveApiFileUrl: (url: string) => url }));

import { GlobeBuildingModelsLayer } from './GlobeBuildingModelsLayer';
import { BuildingEntranceApproaches } from './BuildingEntranceApproaches';

const lng = -114, lat = 51;
const coordinates = [[lng, lat], [lng + 10 / metersPerDegLon(lat), lat],
  [lng + 10 / metersPerDegLon(lat), lat + 12 / METERS_PER_DEG_LAT], [lng, lat + 12 / METERS_PER_DEG_LAT]];
const building = { id: 'imported', project_id: 'project', name: 'Imported building', model_url: '/model.glb',
  height_meters: 8, footprint_coordinates: coordinates, created_at: 'today' } as Building;
const zones: SiteZone[] = [];

describe('imported model grounding lifecycle', () => {
  afterEach(() => { cleanup(); state.slope = 0; state.available.mockReset(); state.loadedAsset.mockClear(); });
  it('keeps proposal identity at distance but requires a mounted source for capture, then releases it', async () => {
    state.status = 'ready';
    const buildings = [{ ...building, lod_urls: { '0': '/source.glb', '3': '/far.glb' } }];
    const ids = new Set([building.id]);
    const loaded = vi.fn();
    // The mock camera at the origin is far from this georeferenced building.
    let confirmSource!: (available: boolean) => void;
    const source = new Promise<boolean>(resolve => { confirmSource = resolve; });
    state.available.mockImplementation(async url => url === '/source.glb' ? source : true);
    const tree = (pin: boolean) => <GlobeBuildingModelsLayer buildings={buildings} zones={zones} terrainHeight={100}
      direct3DProposalBuildingIds={ids} pinProposalDetail={pin} onLoadedIdsChange={loaded} />;
    const view = render(tree(false));
    const frame = () => screen.getByTestId('model-frame').dataset;
    await waitFor(() => expect(state.loadedAsset).toHaveBeenLastCalledWith('/far.glb'));
    expect(frame().identity).toContain('building:imported:building');
    expect(frame().ready).toBeUndefined();
    expect(state.available).not.toHaveBeenCalledWith('/source.glb');

    view.rerender(tree(true));
    await waitFor(() => expect(state.available).toHaveBeenCalledWith('/source.glb'));
    expect(frame().ready).toBeUndefined();
    confirmSource(true);
    await waitFor(() => expect(frame().ready).toBe(building.id));
    expect(state.loadedAsset).toHaveBeenLastCalledWith('/source.glb');

    view.rerender(tree(false));
    await waitFor(() => expect(state.loadedAsset).toHaveBeenLastCalledWith('/far.glb'));
    expect(frame().ready).toBeUndefined();
  });
  it('limits 25 proposals to 20 assets during navigation and restores every source on capture', async () => {
    state.status = 'ready';
    const buildings = Array.from({ length: 25 }, (_, i) => ({
      ...building, id: `b-${i}`, model_url: `/source-${i}.glb`,
    }));
    const ids = new Set(buildings.map(b => b.id));
    const loaded = vi.fn();
    let confirmFirst!: (available: boolean) => void;
    const first = new Promise<boolean>(resolve => { confirmFirst = resolve; });
    state.available.mockImplementation(async url => url === '/source-0.glb' ? first : true);
    const tree = (pin: boolean) => <GlobeBuildingModelsLayer buildings={buildings} zones={zones} terrainHeight={100}
      direct3DProposalBuildingIds={ids} pinProposalDetail={pin} onLoadedIdsChange={loaded} />;
    const view = render(tree(false));
    const readyCount = () => screen.getAllByTestId('model-frame').filter(el => el.dataset.ready).length;
    // Independent assets display even while the first availability request stalls.
    await waitFor(() => expect(readyCount()).toBe(19));
    confirmFirst(true);
    await waitFor(() => expect(readyCount()).toBe(20));
    view.rerender(tree(true));
    await waitFor(() => expect(readyCount()).toBe(25));
    view.rerender(tree(false));
    await waitFor(() => expect(readyCount()).toBe(20));
    expect(screen.getAllByTestId('model-frame')).toHaveLength(25);
  });

  it('does not certify a loading mass until shared ground is ready and withdraws it on refinement', async () => {
    state.status = 'sampling'; state.height = 100;
    const loaded = vi.fn(), issues = vi.fn();
    const tree = () => <GlobeBuildingModelsLayer buildings={[building]} zones={zones} terrainHeight={-200}
      onLoadedIdsChange={loaded} onGroundingIssuesChange={issues} />;
    const view = render(tree());
    await waitFor(() => expect(issues).toHaveBeenLastCalledWith([{ buildingId: 'imported', reason: 'ground_not_ready' }]));
    expect(screen.queryByTestId('model-frame')).toBeNull();
    expect(loaded).toHaveBeenLastCalledWith(new Set());

    state.status = 'ready'; view.rerender(tree());
    await waitFor(() => expect(loaded).toHaveBeenLastCalledWith(new Set(['imported'])));
    expect(Number(screen.getByTestId('model-frame').dataset.height)).toBeCloseTo(100.04);
    expect(issues).toHaveBeenLastCalledWith([]);

    state.status = 'unavailable'; view.rerender(tree());
    await waitFor(() => expect(loaded).toHaveBeenLastCalledWith(new Set()));
    expect(screen.queryByTestId('model-frame')).toBeNull();
    expect(issues).toHaveBeenLastCalledWith([{ buildingId: 'imported', reason: 'ground_not_ready' }]);

    state.status = 'ready'; state.height = 101; view.rerender(tree());
    await waitFor(() => expect(loaded).toHaveBeenLastCalledWith(new Set(['imported'])));
    expect(Number(screen.getByTestId('model-frame').dataset.height)).toBeCloseTo(101.04);
  });
  it('reports a raised entrance through the capture issue callback while keeping its model visible', async () => {
    state.status = 'ready'; state.height = 100; state.slope = .2;
    const loaded = vi.fn(), issues = vi.fn();
    const owner = { id: 'house', zone_type: 'building', building_id: building.id, coordinates,
      properties: {} } as SiteZone;
    render(<BuildingEntranceApproaches zones={[owner]} results={[]}>
      <GlobeBuildingModelsLayer buildings={[building]} zones={[owner]} terrainHeight={-200}
        onLoadedIdsChange={loaded} onGroundingIssuesChange={issues} />
    </BuildingEntranceApproaches>);
    await waitFor(() => expect(issues).toHaveBeenLastCalledWith([
      { buildingId: 'imported', reason: 'entrance_connection_required' },
    ]));
    expect(loaded).toHaveBeenLastCalledWith(new Set(['imported']));
    expect(Number(screen.getByTestId('model-frame').dataset.height)).toBeCloseTo(102.04);
  });
});
