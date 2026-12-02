import { Group } from 'three';
import { loadVerifiedStreetScene } from '@/components/viewer/globe/nativeStreetAssets';
import { instanceStreetModule } from '@/components/viewer/globe/nativeStreetInstances';
import { nativeStreetPilot, placeNativeStreetModules, type NativeStreetPose } from '@/components/viewer/globe/nativeStreetPilot';
import { streetJunctionOverlapsFootprint } from '@/components/viewer/globe/streetJunctionGeometry';
import type { classify } from './fourWay';

export function junctionFurniturePoses({ approaches, layout }: ReturnType<typeof classify>) {
  if (!layout) return [];
  const clearance = { x: 0, y: 0, clearanceM: 0, overlapsFootprint:
    (points: Array<{x: number; y: number}>) => streetJunctionOverlapsFootprint(layout, points) };
  return approaches.flatMap(({ zone, route }) => {
    const pilot = nativeStreetPilot(String(zone.properties?.road_selected_variant_id));
    return pilot ? placeNativeStreetModules(pilot, route, [clearance]) : [];
  });
}

export async function junctionFurniture(result: ReturnType<typeof classify>) {
  const batches = new Map<string, NativeStreetPose[]>();
  for (const pose of junctionFurniturePoses(result)) {
    const batch = batches.get(pose.url);
    if (batch) batch.push(pose);
    else batches.set(pose.url, [pose]);
  }
  const assets = await Promise.all([...batches.values()].map(async poses =>
    ({ poses, scene: await loadVerifiedStreetScene(poses[0]) })));
  const group = new Group();
  for (const { scene, poses } of assets) {
    const batch = instanceStreetModule(scene, poses);
    batch.name = poses[0].kind;
    group.add(batch);
  }
  return group;
}
