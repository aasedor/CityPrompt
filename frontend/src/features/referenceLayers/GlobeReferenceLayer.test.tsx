import { render, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { TransportSnapshot } from '@/features/policyPlans/transportVectors';
import { GlobeReferenceLayer } from './GlobeReferenceLayer';
import { STREET_TYPES_LAYER_ID, streetTypesLayer } from './streetTypes';

const batches = vi.hoisted(() => vi.fn());
vi.mock('@/features/policyPlans/GlobeTransportVectors', () => ({
  GlobeTransportVectors: (props: { mapId: string; data: TransportSnapshot }) => {
    batches(props);
    return null;
  },
}));
vi.mock('./GlobeZoningLabels', () => ({ GlobeZoningLabels: () => null }));
vi.mock('./GlobeZoningSurface', () => ({ GlobeZoningSurface: () => null }));

it('retains the source layer and feature indices when street lines are split by legend colour', () => {
  const layer = streetTypesLayer(['Residential Street', 'Arterial Street', 'Residential Street'].map((kind, index) => ({
    geometry: { type: 'LineString', coordinates: [[-114.07, 51.04], [-114.06, 51.041+index*0.001]] },
    properties: { CTP_CLASS: kind, BUILT_STATUS: 'Built', FULL_NAME: `Street ${index}` },
  })), [-114.08, 51.03, -114.05, 51.05]);
  const { result } = renderHook(() => GlobeReferenceLayer({ layers: [layer], terrainHeight: 1040 }));
  render(<>{result.current.props.children}</>);

  const rendered = batches.mock.calls.map(([props]) => ({
    layer: props.mapId,
    ids: props.data.features.map((feature: { id: string }) => feature.id),
  }));
  expect(rendered).toEqual([
    { layer: `reference:${STREET_TYPES_LAYER_ID}`, ids: ['0:line:0', '2:line:0'] },
    { layer: `reference:${STREET_TYPES_LAYER_ID}`, ids: ['1:line:0'] },
  ]);
});
