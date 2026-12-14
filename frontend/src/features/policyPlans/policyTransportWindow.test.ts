import { expect, it } from 'vitest';
import { clipPolicyTransport, policyTransportBounds } from './policyTransportWindow';
import type { TransportSnapshot } from './transportVectors';

it('retains crossing routes, their IDs and in-window stops while shortening local paths', () => {
  const snapshot: TransportSnapshot = { type: 'FeatureCollection', network: '5a', retrieved: '2026-12-09', sources: {}, featureCount: 3, features: [
    { type: 'Feature', id: 'crossing', properties: { category: 'existing-pathway', source: 'City' },
      geometry: { type: 'LineString', coordinates: [[-114.1, 51], [-114.02, 51], [-113.98, 51], [-113.9, 51]] } },
    { type: 'Feature', id: 'near', properties: { category: 'service-stop', source: 'City' },
      geometry: { type: 'Point', coordinates: [-114, 51] } },
    { type: 'Feature', id: 'far', properties: { category: 'service-stop', source: 'City' },
      geometry: { type: 'Point', coordinates: [-114.2, 51] } },
  ] };
  const local = clipPolicyTransport(snapshot, [-114.05, 50.99, -113.95, 51.01]);
  expect(local.features.map(feature => feature.id)).toEqual(['crossing', 'near']);
  expect(local.features[0].geometry).toEqual({ type: 'LineString', coordinates: [[-114.05, 51], [-113.95, 51]] });
  expect(local.featureCount).toBe(2);
  expect(snapshot.featureCount).toBe(3);
});

it('pads a site by two kilometres and leaves the citywide default for projects without a site', () => {
  const bounds = policyTransportBounds([[-114.07, 51.04], [-114.06, 51.041], [-114.07, 51.041]])!;
  expect((51.04 - bounds[1]) * 111320).toBeCloseTo(2000, 0);
  expect((-114.07 - bounds[0]) * 111320 * Math.cos(51.0405 * Math.PI / 180)).toBeCloseTo(2000, 0);
  expect(policyTransportBounds([])).toBeNull();
});
