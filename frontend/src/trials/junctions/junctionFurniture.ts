import { onCurve,fromCurve } from './curvedArterial';
import bounds from '@/data/nativeStreetModuleBounds.json';
import { Group } from 'three';
import { loadVerifiedStreetScene } from '@/components/viewer/globe/nativeStreetAssets';
import { instanceStreetModule } from '@/components/viewer/globe/nativeStreetInstances';
import { nativeStreetPilot, placeNativeStreetModules, type NativeStreetPose } from '@/components/viewer/globe/nativeStreetPilot';
import { streetJunctionOverlapsFootprint } from '@/components/viewer/globe/streetJunctionGeometry';
import type { classify } from './fourWay';

export function junctionFurniturePoses({ approaches, layout }: ReturnType<typeof classify>, station?:number) {
  if (!layout) return [];
  const clearance = { x: 0, y: 0, clearanceM: 0, overlapsFootprint:
    (points: Array<{x: number; y: number}>) => streetJunctionOverlapsFootprint(layout, points) };
  return approaches.flatMap(({ zone, route }) => {
    const pilot = nativeStreetPilot(String(zone.properties?.road_selected_variant_id));
    if(!pilot)return [];
    const poses=placeNativeStreetModules(pilot,route,[clearance]);
    if(station===undefined)return poses;
    // Rigid objects retain their real dimensions on the curved surface.
    // Recheck in the host frame and remove co-located assets together.
    const blocked=new Set<string>();
    for(const pose of poses){
      const [min,max]=bounds[pose.sha256 as keyof typeof bounds].plan;
      const [x,y]=onCurve(pose.x,pose.y,station);
      const yaw=pose.yaw+(station+pose.x)/180;
      const corners=[[min[0],min[1]],[max[0],min[1]],[max[0],max[1]],[min[0],max[1]]];
      const footprint=corners.flatMap(([u,v],i)=>{
        const next=corners[(i+1)%4];
        const count=Math.max(1,Math.ceil(Math.hypot(next[0]-u,next[1]-v)*pose.scale/.5));
        return Array.from({length:count},(_,j)=>{
          const a=(u+(next[0]-u)*j/count)*pose.scale,b=(v+(next[1]-v)*j/count)*pose.scale;
          const [px,py]=fromCurve(x+a*Math.cos(yaw)-b*Math.sin(yaw),y+a*Math.sin(yaw)+b*Math.cos(yaw),station);
          return {x:px,y:py};
        });
      });
      if(clearance.overlapsFootprint(footprint))blocked.add(pose.x+','+pose.y);
    }
    return poses.filter(p=>!blocked.has(p.x+','+p.y));
  });
}

export async function junctionFurniture(result: ReturnType<typeof classify>, station?:number) {
  const batches = new Map<string, NativeStreetPose[]>();
  for (const pose of junctionFurniturePoses(result,station)) {
    const batch = batches.get(pose.url);
    if (batch) batch.push(pose);
    else batches.set(pose.url, [pose]);
  }
  const assets = await Promise.all([...batches.values()].map(async poses =>
    ({ poses, scene: await loadVerifiedStreetScene(poses[0]) })));
  const group = new Group();
  for (const { scene, poses } of assets) {
    const batch = instanceStreetModule(scene, poses);
    batch.traverse(object => { object.userData.placementAnchors = poses.map(p => [p.x,p.y]); });
    batch.name = poses[0].kind;
    group.add(batch);
  }
  return group;
}
