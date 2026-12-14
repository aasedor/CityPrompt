import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { TransportObject } from '../policyPlans/groundedTransport';

export const SELECTION_INK = '#ffdf38';
export const SELECTION_CASING = '#172433';
export const SELECTION_ORDER = 1000;

// A screen-sized ring keeps a stop identifiable even when its geographic footprint is subpixel.
function pointRingTexture() {
  const size = 32;
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2);
      const color = radius >= 9 && radius <= 13 ? [255, 223, 56] : [23, 36, 51];
      const alpha = Math.max(0, Math.min(1, radius - 5, 16 - radius));
      rgba.set([...color, Math.round(255 * alpha)], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(rgba, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Copy only the selected segments and marker rims from the displayed ground geometry.
 * Numeric keys identify all parts of an imported feature. City network IDs match exactly. */
export function buildVectorSelection(objects: TransportObject[], selected: string | number) {
  const prefix = typeof selected === 'number' ? `${selected}:` : undefined;
  const segments: number[] = [];
  const centers = new Map<string, number[]>();
  const vertex = new THREE.Vector3();
  for (const object of objects) {
    const ids: string[] = object.userData.transportIds;
    const attributes = object.geometry.attributes;
    ids.forEach((id, index) => {
      if (prefix === undefined ? id !== selected : !id.startsWith(prefix)) return;
      if (object instanceof LineSegments2) {
        vertex.fromBufferAttribute(attributes.instanceStart, index).toArray(segments, segments.length);
        vertex.fromBufferAttribute(attributes.instanceEnd, index).toArray(segments, segments.length);
      } else {
        // Each point is a fan of triangles with a common centre and one outer edge per face.
        const first = index * 3;
        const center = vertex.fromBufferAttribute(attributes.position, first).toArray();
        centers.set(center.join(','), center);
        vertex.fromBufferAttribute(attributes.position, first + 1).toArray(segments, segments.length);
        vertex.fromBufferAttribute(attributes.position, first + 2).toArray(segments, segments.length);
      }
    });
  }
  if (!segments.length) return null;
  const group = new THREE.Group();
  group.name = 'site-feature-selection';
  const geometry = new LineSegmentsGeometry().setPositions(segments);
  const lines = [new LineMaterial({ color: SELECTION_CASING, linewidth: 7 }), new LineMaterial({ color: SELECTION_INK, linewidth: 3.5 })]
    .map((material, i) => {
      material.depthWrite = false;
      material.transparent = true;
      material.toneMapped = false;
      const line = new LineSegments2(geometry, material);
      line.renderOrder = SELECTION_ORDER + i;
      group.add(line);
      return line;
    });
  let markers: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | undefined;
  if (centers.size) {
    const positions = new THREE.Float32BufferAttribute([...centers.values()].flat(), 3);
    markers = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', positions), new THREE.PointsMaterial({
      map: pointRingTexture(), size: 24, sizeAttenuation: false, transparent: true, depthWrite: false, toneMapped: false,
    }));
    markers.name = 'selected-point-markers';
    markers.renderOrder = SELECTION_ORDER + 2;
    group.add(markers);
  }
  for (const child of group.children) child.raycast = () => {};
  const materials: THREE.Material[] = lines.map(line => line.material);
  if (markers) materials.push(markers.material);
  return { group, lines, materials, dispose() {
    geometry.dispose();
    lines.forEach(line => line.material.dispose());
    markers?.geometry.dispose();
    markers?.material.map?.dispose();
    markers?.material.dispose();
  } };
}
