import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { buildGroundedTransport } from './groundedTransport';
import { makePolicyGround } from './policyTerrain';
import type { TransportSnapshot } from './transportVectors';
import terrain from './calgaryPolicyTerrain.json';

const data: TransportSnapshot = { type: 'FeatureCollection', network: '5a', retrieved: 'today', sources: {}, featureCount: 2, features: [
  { type: 'Feature', id: 'route', properties: { category: 'existing-pathway', source: 'test' }, geometry: { type: 'LineString', coordinates: [[-114.07, 51.05], [-114.069, 51.05]] } },
  { type: 'Feature', id: 'stop', properties: { category: 'service-stop', source: 'test' }, geometry: { type: 'Point', coordinates: [-114.07, 51.05] } },
] };

const groundFor = (geometry: THREE.BufferGeometry, attribute: string, origin: THREE.Vector3) => {
  const vertices = geometry.getAttribute(attribute);
  return Array.from({ length: vertices.count }, (_, i) => {
    const point = new THREE.Vector3().fromBufferAttribute(vertices, i).add(origin);
    return WGS84_ELLIPSOID.getPositionToCartographic(point, { lat: 0, lon: 0, height: 0 });
  });
};

describe('grounded transportation', () => {
  it('interpolates a sloping bare-earth grid and admits points along its outer edges', () => {
    const at = makePolicyGround(new Int16Array([10000, 10100, 10300, 10400]), {
      bounds: [-114.1, 51, -114, 51.1], columns: 2, rows: 2,
    });
    expect(at(-114.05, 51.05)).toBeCloseTo(1020, 6);
    expect(at(-114, 51.1)).toBeCloseTo(1040, 6);
    expect(at(-114.1, 51)).toBe(1000);
    expect(at(-114.2, 51.05)).toBeNull();
    expect(() => makePolicyGround(new Int16Array(2))).toThrow();
  });

  it('keeps Macleod transit at street elevation beside downtown roofs and follows rising ground to the north', async () => {
    const { readFileSync } = await vi.importActual<{ readFileSync: (file: string) => Uint8Array }>('node:fs');
    const bytes = readFileSync(`public${terrain.asset}`);
    const at = makePolicyGround(new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2));
    expect(at(-114.0585, 51.045)).toBeCloseTo(1028.95, 1);
    expect(at(-114.092, 51.075)! - at(-114.085, 51.06)!).toBeGreaterThan(19);
    const downtown: TransportSnapshot = { ...data, features: [{ ...data.features[0],
      geometry: { type: 'LineString', coordinates: [[-114.0585, 51.044], [-114.0585, 51.045]] } }] };
    const ink = buildGroundedTransport(downtown, 'mdp-2', 970, { groundAt: at, initialHeight: 1195 });
    const route = ink.objects[0];
    const points = groundFor(route.geometry, 'instanceEnd', ink.origin);
    expect(points.length).toBeGreaterThan(8);
    for (const p of points) {
      expect(p.height).toBeCloseTo(at(p.lon * 180 / Math.PI, p.lat * 180 / Math.PI)! + 0.2, 1);
      expect(p.height).toBeLessThan(1030);
    }
    ink.dispose();
  });

  it('depth-tests lines and point disks with preserved feature identifiers and explicit map picking', () => {
    const ink = buildGroundedTransport(data, 'ctp-2', 970, { groundAt: (lng) => 1000 + (lng + 114.07) * 10000 });
    expect(ink.objects).toHaveLength(2);
    expect(ink.objects[0]).toBeInstanceOf(LineSegments2);
    for (const object of ink.objects) {
      const material = object.material as THREE.Material;
      expect(material.depthTest).toBe(true);
      expect(material.depthWrite).toBe(false);
      expect(object.userData.cityPolicyId).toBe('ctp-2');
      expect(typeof object.userData.policyRaycast).toBe('function');
    }
    expect(ink.objects[0].userData.transportIds.every((id: string) => id === 'route')).toBe(true);
    expect(ink.objects[1].userData.transportIds).toEqual(Array(16).fill('stop'));
    const points = groundFor(ink.objects[1].geometry, 'position', ink.origin);
    expect(Math.max(...points.map(p => p.height)) - Math.min(...points.map(p => p.height))).toBeGreaterThan(1);
    ink.dispose();
  });

  it('preserves an explicit level site reference and keeps each public point symbol compact', () => {
    const ink = buildGroundedTransport(data, 'reference:public-data', 990, { referenceHeight: 1042, pointRadius: 2.5, groundAt: () => 999 });
    const route = groundFor(ink.objects[0].geometry, 'instanceStart', ink.origin);
    expect(route.length).toBeGreaterThan(5);
    for (const point of [...route, ...groundFor(ink.objects[1].geometry, 'position', ink.origin)]) {
      expect(point.height).toBeCloseTo(1042.2, 2);
    }
    const vertices = ink.objects[1].geometry.getAttribute('position');
    const center = new THREE.Vector3().fromBufferAttribute(vertices, 0);
    for (let i = 0; i < vertices.count; i++) expect(new THREE.Vector3().fromBufferAttribute(vertices, i).distanceTo(center)).toBeLessThan(2.55);
    ink.dispose();
  });

  it('omits uncovered segments and zero-length lines and can use the local reference outside Calgary', () => {
    expect(buildGroundedTransport(data, 'test', 0, { groundAt: () => null }).objects).toHaveLength(0);
    const fallback = buildGroundedTransport(data, 'test', 0, { groundAt: () => null, initialHeight: 44 });
    expect(groundFor(fallback.objects[0].geometry, 'instanceStart', fallback.origin)[0].height).toBeCloseTo(44.2, 2);
    fallback.dispose();
    const repeated: TransportSnapshot = { ...data, features: [{ ...data.features[0],
      geometry: { type: 'LineString', coordinates: [[-114.07, 51.05], [-114.07, 51.05]] } }] };
    expect(buildGroundedTransport(repeated, 'test', 0, { referenceHeight: 1042 }).objects).toHaveLength(0);
  });
});
