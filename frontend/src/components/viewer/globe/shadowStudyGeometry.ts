import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import { getDirect3DProposalRole, isExcludedFromDirect3DCapture } from './direct3dCapture';

export interface ShadowStudySite {
  longitude: number;
  latitude: number;
  height: number;
  radius: number;
}

export function shadowGroundFrame(site: ShadowStudySite) {
  const east = new THREE.Vector3(), north = new THREE.Vector3(), up = new THREE.Vector3();
  const latitude = THREE.MathUtils.degToRad(site.latitude);
  const longitude = THREE.MathUtils.degToRad(site.longitude);
  WGS84_ELLIPSOID.getEastNorthUpAxes(latitude, longitude, east, north, up);
  const centre = WGS84_ELLIPSOID.getCartographicToPosition(latitude, longitude, site.height, new THREE.Vector3());
  const groundToWorld = new THREE.Matrix4().makeBasis(east, north, up).setPosition(centre);
  return { east, north, up, centre, groundToWorld, worldToGround: groundToWorld.clone().invert() };
}

export function shadowCasters(scene: THREE.Scene): THREE.Mesh[] {
  const casters: THREE.Mesh[] = [];
  scene.traverseVisible(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || isExcludedFromDirect3DCapture(mesh)) return;
    const role = getDirect3DProposalRole(mesh);
    if (role === 'building' || role === 'park') {
      casters.push(mesh);
      return;
    }
    for (let parent: THREE.Object3D | null = mesh; parent; parent = parent.parent) {
      if (parent.userData.shadowStudyTree === true) {
        casters.push(mesh);
        return;
      }
    }
  });
  return casters;
}

export function shadowStudyArea(site: ShadowStudySite, coordinates: readonly (readonly [number, number])[]) {
  const { worldToGround } = shadowGroundFrame(site);
  const point = new THREE.Vector3();
  return coordinates.map(([longitude, latitude]) => {
    WGS84_ELLIPSOID.getCartographicToPosition(
      THREE.MathUtils.degToRad(latitude), THREE.MathUtils.degToRad(longitude), site.height, point,
    ).applyMatrix4(worldToGround);
    return [point.x, point.y] as const;
  });
}

/** Project the design boundary and, in plan, measure scale at the design ground. */
export function shadowStudyDiagram(
  site: ShadowStudySite, coordinates: readonly (readonly [number, number])[],
  camera: THREE.Camera, width: number, height: number,
) {
  const { centre, east, north, up, groundToWorld } = shadowGroundFrame(site);
  camera.updateMatrixWorld(true);
  const facing = camera.getWorldDirection(new THREE.Vector3());
  const eye = camera.getWorldPosition(new THREE.Vector3());
  const project = (point: THREE.Vector3) => {
    point.project(camera);
    return [(point.x + 1) / 2, (1 - point.y) / 2] as const;
  };
  const points = shadowStudyArea(site, coordinates).map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(groundToWorld));
  const outline = points.every(point => point.clone().sub(eye).dot(facing) > 0) ? points.map(project) : [];
  let metresPerPixel: number | undefined;
  let northRadians: number | undefined;
  if (facing.dot(up) <= -Math.cos(10 * Math.PI / 180) && centre.clone().sub(eye).dot(facing) > 0) {
    const [x0, y0] = project(centre.clone());
    const [x1, y1] = project(centre.clone().addScaledVector(east, 25));
    const [northX, northY] = project(centre.clone().addScaledVector(north, 25));
    const pixels = Math.hypot((x1 - x0) * width, (y1 - y0) * height);
    if (Number.isFinite(pixels) && pixels > 0) metresPerPixel = 25 / pixels;
    northRadians = Math.atan2((northX - x0) * width, (y0 - northY) * height);
  }
  return { outline, metresPerPixel, northRadians };
}

/** Copy the authored meshes to site-local metres in short batches before handing them to the worker. */
export async function collectShadowTriangles(scene: THREE.Scene, site: ShadowStudySite, signal: AbortSignal) {
  signal.throwIfAborted();
  const { worldToGround } = shadowGroundFrame(site);
  const entries = shadowCasters(scene).flatMap(mesh => {
    const position = mesh.geometry.getAttribute('position');
    if (!position) return [];
    const index = mesh.geometry.getIndex();
    const { start, count } = mesh.geometry.drawRange;
    const available = (index?.count ?? position.count) - start;
    const end = start + Math.max(0, Math.floor(Math.min(available, count) / 3) * 3);
    const instances = (mesh as THREE.InstancedMesh).isInstancedMesh ? mesh as THREE.InstancedMesh : null;
    return [{ mesh, position, index, start, end, instances }];
  });
  const size = entries.reduce((total, item) => total + (item.end - item.start) * (item.instances?.count ?? 1) * 3, 0);
  const triangles = new Float32Array(size);
  const matrix = new THREE.Matrix4(), instance = new THREE.Matrix4(), vertex = new THREE.Vector3();
  let cursor = 0;
  let resumeAt = performance.now() + 8;
  for (const { mesh, position, index, start, end, instances } of entries) {
    mesh.updateWorldMatrix(true, false);
    for (let i = 0; i < (instances?.count ?? 1); i++) {
      matrix.multiplyMatrices(worldToGround, mesh.matrixWorld);
      if (instances) {
        instances.getMatrixAt(i, instance);
        matrix.multiply(instance);
      }
      for (let j = start; j < end; j++) {
        vertex.fromBufferAttribute(position, index ? index.getX(j) : j).applyMatrix4(matrix);
        triangles[cursor++] = vertex.x;
        triangles[cursor++] = vertex.y;
        triangles[cursor++] = vertex.z;
        if ((j & 2047) === 0 && performance.now() >= resumeAt) {
          await new Promise<void>(resolve => window.setTimeout(resolve, 0));
          signal.throwIfAborted();
          resumeAt = performance.now() + 8;
        }
      }
    }
  }
  return triangles;
}
