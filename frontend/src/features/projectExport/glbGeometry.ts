import {
  Box3, BufferGeometry, DoubleSide, ExtrudeGeometry, Group, LineBasicMaterial, LineLoop, Mesh,
  MeshStandardMaterial, Shape, ShapeGeometry, Vector2, Vector3, type ColorRepresentation, type Object3D,
} from 'three';
import { CALGARY_3TM, localProjector } from './projection';

// Projection is centred on the site meridian so model yaw remains relative to
// true north. GLB axes are east (+X), up (+Y) and south (+Z).
export function glbProjector(origin: [number, number]) {
  return localProjector(origin, { ...CALGARY_3TM, centralMeridian: origin[0], scale: 1 });
}

export type GlbProjector = ReturnType<typeof glbProjector>;

export function validMapPoint(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length >= 2 && Number.isFinite(value[0]) && Number.isFinite(value[1])
    && Math.abs(value[0]) <= 180 && Math.abs(value[1]) < 90;
}

export function openGlbRing(coordinates?: number[][]): number[][] {
  const points = (coordinates ?? []).filter(validMapPoint)
    .filter(([lng, lat], i, all) => i === 0 || lng !== all[i - 1][0] || lat !== all[i - 1][1]);
  if (points.length > 1 && points[0][0] === points[points.length - 1][0] && points[0][1] === points[points.length - 1][1]) {
    points.pop();
  }
  return points;
}

function planarRing(ring: number[][], project: GlbProjector): Vector2[] | null {
  const points = openGlbRing(ring).map(project).map(([east, north]) => new Vector2(east, north));
  const doubleArea = points.reduce((sum, point, i) => {
    const next = points[(i + 1) % points.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0);
  return points.length >= 3 && Number.isFinite(doubleArea) && Math.abs(doubleArea) > 1e-6 ? points : null;
}

export function footprintMesh(
  ring: number[][], project: GlbProjector, color: ColorRepresentation, height?: number, holes: number[][][] = [],
) {
  const points = planarRing(ring, project);
  if (!points) return null;
  const shape = new Shape(points);
  for (const ring of holes) {
    const points = planarRing(ring, project);
    if (points) shape.holes.push(new Shape(points));
  }
  const geometry = height
    ? new ExtrudeGeometry(shape, { bevelEnabled: false, depth: height, steps: 1 })
    : new ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  return new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.85, side: DoubleSide }));
}

export function outlineMesh(ring: number[][], project: GlbProjector, color: ColorRepresentation) {
  const points = planarRing(ring, project);
  if (!points) return null;
  const geometry = new BufferGeometry().setFromPoints(points.map(p => new Vector3(p.x, 0, -p.y)));
  return new LineLoop(geometry, new LineBasicMaterial({ color }));
}

export function enuMesh(geometry: BufferGeometry | null, color: ColorRepresentation, name: string) {
  if (!geometry || !geometry.getAttribute('position')?.count) return null;
  geometry.rotateX(-Math.PI / 2);
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.85, side: DoubleSide }));
  mesh.name = name;
  return mesh;
}

export function metricGroup(east: number, north: number, yaw = 0, height = 0) {
  const group = new Group();
  group.position.set(east, height, -north);
  // An up-axis rotation maps +east toward +north in both coordinate frames.
  group.rotation.y = yaw;
  return group;
}

export function hasMesh(group: Object3D): boolean {
  let found = false;
  group.traverseVisible(node => {
    if ((node as Mesh).isMesh && (node as Mesh).geometry.getAttribute('position')?.count) found = true;
  });
  return found && !new Box3().setFromObject(group).isEmpty();
}
