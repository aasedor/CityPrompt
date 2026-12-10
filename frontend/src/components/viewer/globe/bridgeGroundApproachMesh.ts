import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import type { SiteZone } from '@/types';
import { METERS_PER_DEG_LAT, metersPerDegLon } from '../mapEngine/geoUtils';
import { bridgeGroundApproachesForZone } from './bridgeGroundApproaches';
import { PUBLIC_REALM_GROUND_SURFACE_LIFT_METERS } from './publicRealmDepthPolicy';
import type { BridgePoint } from './roadBridgeAccess';

const finishes = {
  road: new Color('#505150'), walk: new Color('#b9b7af'), edge: new Color('#a5a39b'), wall: new Color('#a49e91'),
  white: new Color('#eeeae0'), yellow: new Color('#d7af45'),
};

export function bridgeGroundApproachMesh(zone: Pick<SiteZone, 'properties'>, centroid: { lng: number; lat: number },
  project?: (point: [number, number]) => [number, number]): BufferGeometry | null {
  const layout = bridgeGroundApproachesForZone(zone);
  if (!layout) return null;
  const longitudeScale = metersPerDegLon(centroid.lat);
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
  const add = ([lateral, station, height]: BridgePoint, color: Color) => {
    const point = layout.toCoordinate(lateral, station);
    const [x, y] = project ? project(point) : [(point[0] - centroid.lng) * longitudeScale, (point[1] - centroid.lat) * METERS_PER_DEG_LAT];
    vertices.push(x, y, height);
    colors.push(color.r, color.g, color.b);
  };
  for (const { direction, bands } of layout.ends) for (const { corners, material, retain } of bands) {
    const offset = vertices.length / 3;
    corners.forEach(point => add(point, finishes[material]));
    for (let i = 0; i < corners.length - 2; i += 2) {
      const a = offset + i;
      if (direction > 0) indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      else indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      if (!retain) continue;
      for (const side of [0, 1]) {
        const start = corners[i + side], end = corners[i + side + 2];
        const ground = PUBLIC_REALM_GROUND_SURFACE_LIFT_METERS;
        if (Math.max(start[2], end[2]) - ground < 1e-6) continue;
        const base = vertices.length / 3;
        add(start, finishes.wall); add(end, finishes.wall);
        add([start[0], start[1], ground], finishes.wall); add([end[0], end[1], ground], finishes.wall);
        if ((side === 0) === (direction > 0)) indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        else indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
