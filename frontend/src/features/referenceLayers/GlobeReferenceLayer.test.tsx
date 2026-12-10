import { render, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { TransportSnapshot } from '@/features/policyPlans/transportVectors';
import { GlobeReferenceLayer } from './GlobeReferenceLayer';
import { STREET_TYPES_LAYER_ID, streetTypesLayer } from './streetTypes';
import { COMMUNITY_LAYER_ID } from '../publicData/communityProfile';
import type { ReferenceLayer } from './api';

const batches = vi.hoisted(() => vi.fn());
const surfaces = vi.hoisted(() => vi.fn());
const areaSelections = vi.hoisted(() => vi.fn());
vi.mock('@/features/policyPlans/GlobeTransportVectors', () => ({
  GlobeTransportVectors: (props: { mapId: string; data: TransportSnapshot }) => {
    batches(props);
    return null;
  },
}));
vi.mock('./GlobeZoningLabels', () => ({ GlobeZoningLabels: () => null }));
vi.mock('./GlobeZoningSurface', () => ({
  GlobeZoningSurface: (props: unknown) => { surfaces(props); return null; },
  GlobeAreaSelection: (props: unknown) => { areaSelections(props); return null; },
}));

it('retains the source layer and feature indices when street lines are split by legend colour', () => {
  const layer = streetTypesLayer(['Residential Street', 'Arterial Street', 'Residential Street'].map((kind, index) => ({
    geometry: { type: 'LineString', coordinates: [[-114.07, 51.04], [-114.06, 51.041+index*0.001]] },
    properties: { CTP_CLASS: kind, BUILT_STATUS: 'Built', FULL_NAME: `Street ${index}` },
  })), [-114.08, 51.03, -114.05, 51.05]);
  const selection = { layerId: layer.id, featureIndex: 2, revision: layer.content_hash ?? layer.created_at };
  const { result } = renderHook(() => GlobeReferenceLayer({ layers: [layer], terrainHeight: 1040, selection }));
  render(<>{result.current.props.children}</>);

  const rendered = batches.mock.calls.map(([props]) => ({
    layer: props.mapId,
    ids: props.data.features.map((feature: { id: string }) => feature.id),
    selected: props.selectedFeature,
  }));
  expect(rendered).toEqual([
    { layer: `reference:${STREET_TYPES_LAYER_ID}`, ids: ['0:line:0', '2:line:0'], selected: 2 },
    { layer: `reference:${STREET_TYPES_LAYER_ID}`, ids: ['1:line:0'], selected: undefined },
  ]);
});

it('draws complete community areas in plan view and restores building occlusion on tilt', () => {
  const polygon = { type: 'Polygon', coordinates: [[[0, 0], [2, 0], [2, 2], [0, 0]]] };
  const layer = { id: COMMUNITY_LAYER_ID, opacity: 1, created_at: '1', bounds: [0, 0, 2, 2],
    feature_collection: { features: [{ geometry: polygon }, { geometry: polygon }] } } as unknown as ReferenceLayer;
  const selection = { layerId: layer.id, featureIndex: 0, revision: '1' };
  const view = render(<GlobeReferenceLayer layers={[layer]} terrainHeight={1000} overhead selection={selection} />);
  expect(surfaces.mock.lastCall?.[0]).toMatchObject({ depthTest: false, fill: true, lines: true });
  expect(areaSelections.mock.lastCall?.[0]).toMatchObject({ id: '0', depthTest: false });
  view.rerender(<GlobeReferenceLayer layers={[layer]} terrainHeight={1000} selection={{ ...selection, featureIndex: 1 }} />);
  expect(surfaces.mock.lastCall?.[0]).toMatchObject({ depthTest: true });
  expect(areaSelections.mock.lastCall?.[0]).toMatchObject({ id: '1', depthTest: true });
  areaSelections.mockClear();
  view.rerender(<GlobeReferenceLayer layers={[layer]} terrainHeight={1000} />);
  expect(areaSelections).not.toHaveBeenCalled();
});
