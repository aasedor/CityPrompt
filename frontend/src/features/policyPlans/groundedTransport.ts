import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { transportStyle, type TransportCategory, type TransportSnapshot } from './transportVectors';
import type { PolicyGroundHeight } from './policyTerrain';

const RAD = Math.PI / 180;
const LIFT = 0.2;
const NO_HIT = () => {};
export type TransportObject = LineSegments2 | THREE.Mesh;

export function disposeTransportObjects(objects: TransportObject[]) {
  for (const object of objects) {
    object.geometry.dispose();
    (object.material as THREE.Material).dispose();
    if (object instanceof THREE.InstancedMesh) THREE.InstancedMesh.prototype.dispose.call(object);
  }
}

/** Place each vertex at geographic ground before uploading the geometry. A
 * city's photogrammetric mesh is also its roofs and trees, so it cannot supply
 * ground samples. The depth buffer handles city buildings in front of the ink. */
export function buildGroundedTransport(data: TransportSnapshot, mapId: string, order: number, options: {
  pointRadius?: number; referenceHeight?: number; initialHeight?: number; groundAt?: PolicyGroundHeight;
} = {}) {
  const origin = WGS84_ELLIPSOID.getCartographicToPosition(51.05 * RAD, -114.07 * RAD, 0, new THREE.Vector3());
  const vertices = new Map<string, THREE.Vector3 | null>();
  const position = (lng: number, lat: number, fixed?: number): THREE.Vector3 | null => {
    const key = `${lng.toFixed(8)},${lat.toFixed(8)},${fixed ?? ''}`;
    if (vertices.has(key)) return vertices.get(key)!;
    const height = fixed ?? options.referenceHeight ?? options.groundAt?.(lng, lat) ?? options.initialHeight;
    const value = height !== undefined && Number.isFinite(height)
      ? WGS84_ELLIPSOID.getCartographicToPosition(lat * RAD, lng * RAD, height + LIFT, new THREE.Vector3()).sub(origin)
      : null;
    vertices.set(key, value);
    return value;
  };
  type Batch = { lines: number[]; lineIds: string[]; triangles: number[]; pointIds: string[] };
  const batches = new Map<TransportCategory, Batch>();
  for (const feature of data.features) {
    const category = feature.properties.category;
    let batch = batches.get(category);
    if (!batch) {
      batch = { lines: [], lineIds: [], triangles: [], pointIds: [] };
      batches.set(category, batch);
    }
    if (feature.geometry.type === 'Point') {
      const [lng, lat] = feature.geometry.coordinates;
      const center = position(lng, lat);
      if (!center) continue;
      const fixed = options.pointRadius === undefined ? undefined
        : options.referenceHeight ?? options.groundAt?.(lng, lat) ?? options.initialHeight;
      const radius = options.pointRadius !== undefined ? Math.max(0.5, Math.min(6, options.pointRadius))
        : category === 'service-stop' ? 6 : category === 'transit-centre' ? 17 : 28;
      const ring = Array.from({ length: 16 }, (_, index) => position(
        lng + Math.cos(index * Math.PI / 8) * radius / (111320 * Math.cos(lat * RAD)),
        lat + Math.sin(index * Math.PI / 8) * radius / 111320, fixed ?? undefined,
      ));
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        if (a && b) {
          batch.triangles.push(center.x, center.y, center.z, a.x, a.y, a.z, b.x, b.y, b.z);
          batch.pointIds.push(feature.id);
        }
      }
      continue;
    }
    const lines = feature.geometry.type === 'LineString' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    for (const line of lines) {
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], b = line[i];
        const distance = Math.hypot((b[0] - a[0]) * 111320 * Math.cos(a[1] * RAD), (b[1] - a[1]) * 111320);
        if (distance < 0.001) continue;
        const count = Math.ceil(distance / 10);
        let start = position(a[0], a[1]);
        for (let n = 1; n <= count; n++) {
          const end = position(a[0] + (b[0] - a[0]) * n / count, a[1] + (b[1] - a[1]) * n / count);
          if (start && end) {
            batch.lines.push(start.x, start.y, start.z, end.x, end.y, end.z);
            batch.lineIds.push(feature.id);
          }
          start = end;
        }
      }
    }
  }
  const objects: TransportObject[] = [];
  const add = (object: TransportObject, ids: string[], offset: number) => {
    object.userData = { cityPolicyId: mapId, transportIds: ids, policyRaycast: object.raycast.bind(object) };
    object.raycast = NO_HIT;
    object.renderOrder = order + offset;
    objects.push(object);
  };
  for (const [category, batch] of batches) {
    const style = transportStyle(category);
    if (batch.lines.length) {
      const object = new LineSegments2(new LineSegmentsGeometry().setPositions(batch.lines), new LineMaterial({
        color: style.color, linewidth: 4, transparent: true, depthTest: true, depthWrite: false,
        toneMapped: false, dashed: style.dashed, dashSize: 30, gapSize: 20,
      }));
      object.computeLineDistances();
      add(object, batch.lineIds, 0);
    }
    if (batch.triangles.length) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.triangles, 3));
      const material = new THREE.MeshBasicMaterial({
        color: style.color, transparent: true, depthTest: true, depthWrite: false, toneMapped: false,
        side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      });
      add(new THREE.Mesh(geometry, material), batch.pointIds, 0.5);
    }
  }
  return { origin, objects, dispose: () => disposeTransportObjects(objects) };
}
