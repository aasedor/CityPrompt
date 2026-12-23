import * as T from 'three';
import { riseGroups, toRise } from './streetFittings';
import type { streetFittings } from './streetFittings';
import type { StreetPack } from './streetGeometry';

// Relative heights sampled from the Open Calgary terrain grid along C-102.
// Used only to drape the approach stripe in the panorama. No changes to the
// published plan, curb footprints, line alignments or source GLB.
const approach = [
  [-170, 8.9], [-160, 8.68], [-140, 8], [-120, 6.83], [-100, 5.35],
  [-80, 3.81], [-60, 2.36], [-50, 1.62], [-40, 1.02], [-30, .53],
  [-20, .17], [-16, 0],
] as const;

export function approachHeight(z: number) {
  if (z <= approach[0][0]) return approach[0][1];
  for (let i = 1; i < approach.length; i++) {
    const [b, y] = approach[i];
    if (z > b) continue;
    const [a, x] = approach[i - 1];
    return x + (y - x) * (z - a) / (b - a);
  }
  return 0;
}

// Match by the drawing registration, never by a photo or array order.
// Fail closed if an expected slab is omitted, reused or at the wrong elevation.
export function riseMounts(scene: T.Group, pack: StreetPack) {
  const tops: T.Mesh[] = [];
  const ray = new T.Raycaster();
  scene.updateMatrixWorld(true);
  scene.traverseVisible(mesh => {
    if (mesh instanceof T.Mesh && mesh.name.startsWith('C102_slab')) {
      tops.push(mesh);
    }
  });
  const mounts = riseGroups(pack).flatMap(name => pack.geometry[name].map(unit => {
    const [x,z] = toRise(unit.c);
    // Check against real triangles at the centre and all four corners of
    // the 230 mm mounting plate. A bounding box can include empty road.
    const sample = (dx: number, dz: number) => {
      ray.set(new T.Vector3(x + dx,1,z + dz), new T.Vector3(0,-1,0));
      return ray.intersectObjects(tops, false).find(hit => Math.abs(hit.point.y - .15) < .001);
    };
    const top = sample(0,0);
    const edge = [-.115,.115];
    if (!top || !edge.every(dx => edge.every(dz => sample(dx,dz)?.object === top.object))) {
      throw Error('C-102 sign base outside the displayed island');
    }
    tops.splice(tops.indexOf(top.object as T.Mesh),1);
    return { unit, name, x, z, y:top.point.y };
  }));
  if (tops.length || mounts.length !== 13) throw Error('Unexpected C-102 curb coverage');
  return mounts;
}

export function fitRiseSigns(scene: T.Group, pack: StreetPack, fittings: ReturnType<typeof streetFittings>) {
  const examples = new T.Group();
  examples.name = 'Illustrative signs';
  examples.visible = false;
  for (const { unit, name, x, y, z } of riseMounts(scene,pack)) {
    if (!unit.faces?.length) continue;
    const { group } = fittings.build(unit);
    group.position.set(x,y,z);
    group.name = name + ' ' + group.name;
    (unit.basis === 'example' ? examples : scene).add(group);
  }
  scene.add(examples);
  return examples;
}

export function finishPantego(scene: T.Group) {
  scene.traverse(mesh => {
    if (!(mesh instanceof T.Mesh)) return;
    const geometry: T.BufferGeometry = mesh.geometry;
    geometry.computeBoundingBox();
    // The next intersection is not reliably registered and trees obscure
    // the road beyond it. Other street cameras cover its nine distant units.
    if (geometry.boundingBox!.min.z > 50) {
      mesh.visible = false;
      return;
    }
    // Keep contact shadows on the road without slab self-shadowing.
    if (mesh.name.startsWith('C102_slab')) mesh.receiveShadow = false;
    if (!/^(white|yellow)_line/.test(mesh.name)) return;
    const points = geometry.getAttribute('position');
    for (let i = 0; i < points.count; i++) {
      points.setY(i, points.getY(i) + approachHeight(points.getZ(i)));
    }
    points.needsUpdate = true;
    geometry.computeBoundingSphere();
    const mat: T.MeshStandardMaterial = mesh.material;
    mat.transparent = true;
    mat.depthWrite = false;
    mat.forceSinglePass = true;
    mat.opacity = .68;
    mat.color.multiplyScalar(.83);
    // Fade the distant paint into the existing pavement before the edge
    // of the canopy. Perform this in plan space so the mask moves with pans.
    mat.onBeforeCompile = shader => {
      shader.vertexShader = 'varying vec2 road;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nroad = position.xz;');
      shader.fragmentShader = 'varying vec2 road;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>', `#include <color_fragment>
        float distanceFade = smoothstep(-114., -75., road.y) * (1. - smoothstep(37., 53., road.y));
        float flecks = fract(sin(dot(floor(road * 16.),vec2(12.9898,78.233))) * 43758.5453);
        diffuseColor.a *= distanceFade * (.82 + .18 * flecks);`);
    };
    mat.customProgramCacheKey = () => 'pantego-markings-v1';
  });
}
