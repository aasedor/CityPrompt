import { expect, it } from 'vitest';
import * as THREE from 'three';
import { buildGroundedTransport } from '../policyPlans/groundedTransport';
import type { TransportSnapshot } from '../policyPlans/transportVectors';
import { buildVectorSelection } from './siteFeatureSelection';

it('highlights every part of one feature at its rendered elevation and leaves neighbouring features pickable', () => {
  const data: TransportSnapshot = { type: 'FeatureCollection', network: '5a', retrieved: '', sources: {}, featureCount: 4, features: [
    ...['1:line:0', '1:line:1', '10:line:0'].map((id, index) => ({
      type: 'Feature' as const, id, properties: { category: 'existing-pathway' as const, source: '' },
      geometry: { type: 'LineString' as const, coordinates: [[-114.07, 51.05 + index * 0.001], [-114.0699, 51.05 + index * 0.001]] },
    })),
    { type: 'Feature', id: '1:point:0', properties: { category: 'service-stop', source: '' }, geometry: { type: 'Point', coordinates: [-114.07, 51.05] } },
  ] };
  const base = buildGroundedTransport(data, 'reference:test', 990, { referenceHeight: 1040 });
  const selection = buildVectorSelection(base.objects, 1)!;
  expect(selection.group.name).toBe('site-feature-selection');
  expect(selection.lines[0].geometry.attributes.instanceStart.count).toBe(18); // two segments and a 16-sided stop
  const source = base.objects[0].geometry.attributes.instanceStart;
  const highlight = selection.lines[0].geometry.attributes.instanceStart;
  expect(new THREE.Vector3().fromBufferAttribute(highlight, 0)).toEqual(new THREE.Vector3().fromBufferAttribute(source, 0));
  expect(selection.group.getObjectByName('selected-point-markers')).toBeDefined();
  expect(selection.group.children.every(object => !object.userData.policyRaycast)).toBe(true);
  expect(base.objects.every(object => typeof object.userData.policyRaycast === 'function')).toBe(true);
  const exact = buildVectorSelection(base.objects, '10:line:0')!;
  expect(exact.lines[0].geometry.attributes.instanceStart.count).toBe(1);
  expect(exact.group.getObjectByName('selected-point-markers')).toBeUndefined();
  expect(buildVectorSelection(base.objects, 'missing')).toBeNull();
  selection.dispose();
  exact.dispose();
  base.dispose();
});
