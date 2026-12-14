import { expect,it } from 'vitest';
import { onCurve,projectStation } from './curvedArterial';
import { classify,profiles,fourWayModel } from './fourWay';
import { detectConnectedStreetIntersections } from '@/components/viewer/globe/streetGraphIntersections';
import { resolveStreetJunctionLayout } from '@/components/viewer/globe/streetJunctionGeometry';
const profile=(id:string)=>profiles.find(p=>p.id===id)!;
const cycle=profile('student_cycle_avenue_v1');
it('keeps the arterial endpoints and the station under the pointer fixed',()=>{
  for(const station of [-30,0,12,30]){
    expect(projectStation(...onCurve(0,0,station))).toBeCloseTo(station,9);
    for(const end of [-120,120])expect(onCurve(end-station,0,station)).toEqual(onCurve(end,0,0));
  }
});
it('restores the same T corner after a coordinate change and JSON round trip',()=>{
  const result=classify(profile('calgary_arterial_4lane_50_manual_v1'),cycle,65,3);
  const zones=result.approaches.map(a=>a.zone);
  const [before]=detectConnectedStreetIntersections(zones,true);
  expect(before.settingsId).toBeTruthy();
  const owner=zones.find(z=>z.id===result.layout?.surfaceZoneId)!;
  owner.properties={...owner.properties,junction_corner_settings:{[before.settingsId!]:{'-1,1':{radius:1.25,vehicle:'bus'}}}};
  const moved=JSON.parse(JSON.stringify(zones)) as typeof zones;
  for(const zone of moved){
    for(const p of zone.coordinates)p[0]+=.0001;
    for(const p of zone.properties!.plan_centerline as number[][])p[0]+=.0001;
  }
  const [after]=detectConnectedStreetIntersections(moved,true);
  expect(after.id).not.toBe(before.id);
  expect(after.settingsId).toBe(before.settingsId);
  expect(resolveStreetJunctionLayout(after,moved)?.cornerDesign?.settings?.['-1,1']?.radius).toBe(1.25);
});
it('carries all four authored tram rails across a four-way junction',()=>{
  const group=fourWayModel(classify(profile('student_grass_tram_avenue_v1'),cycle,105,4));
  expect(group.children.filter(o=>o.name==='Tram rail')).toHaveLength(4);
});
