import { BufferGeometry, Float32BufferAttribute } from 'three';
import type { SiteZone } from '@/types';
import { METERS_PER_DEG_LAT, metersPerDegLon } from '../mapEngine/geoUtils';
import { bridgeGroundApproachesForZone } from './bridgeGroundApproaches';
import { PUBLIC_REALM_GROUND_SURFACE_LIFT_METERS } from './publicRealmDepthPolicy';

/** Match the native module's east/north frame and the walkable approach
 * profile. The prepared surface supports its low apron and ramp edges. */
export function bridgeGroundApproachMesh(zone: Pick<SiteZone, 'properties'>, centroid: { lng: number; lat: number }): BufferGeometry | null {
  const layout = bridgeGroundApproachesForZone(zone);
  if (!layout) return null;
  const longitudeScale = metersPerDegLon(centroid.lat);
  const vertices: number[] = [];
  const indices: number[] = [];
  const add = ([lateral, station, height]: [number, number, number]) => {
    const [lng, lat] = layout.toCoordinate(lateral, station);
    vertices.push((lng - centroid.lng) * longitudeScale, (lat - centroid.lat) * METERS_PER_DEG_LAT, height);
  };
  for (const { direction, corners } of layout.ends) {
    const offset = vertices.length / 3;
    corners.forEach(add);
    for (let i = 0; i < corners.length - 2; i += 2) {
      const a = offset + i;
      if (direction > 0) indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      else indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      for (const side of [0, 1]) {
        const start = corners[i + side];
        const end = corners[i + side + 2];
        const ground = PUBLIC_REALM_GROUND_SURFACE_LIFT_METERS;
        if (Math.max(start[2], end[2]) - ground < 1e-6) continue;
        const base = vertices.length / 3;
        add(start);
        add(end);
        add([start[0], start[1], ground]);
        add([end[0], end[1], ground]);
        if ((side === 0) === (direction > 0)) indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        else indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
