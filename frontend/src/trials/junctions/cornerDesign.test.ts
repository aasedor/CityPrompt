import {describe, expect, it} from 'vitest';
import {cornersFor, sweptPreview} from '@/components/viewer/globe/streetCornerReturn';
import {detectConnectedStreetIntersections} from '@/components/viewer/globe/streetGraphIntersections';
import {resolveStreetJunctionLayout, buildSectionJunctionGeometry} from '@/components/viewer/globe/streetJunctionGeometry';
import {classify, profiles} from './fourWay';

const first=profiles.find(p=>p.id==='calgary_arterial_high_activity_manual_v1')!;
const second=profiles.find(p=>p.id==='calgary_collector_manual_v1')!;
describe('saved 3D corner designs',()=>{
  for(const angle of [60,90,120])it('reconstructs edited corner and protected cycle tracks at '+angle+' degrees',()=>{
    const result=classify(first,second,angle), zones=result.approaches.map(a=>a.zone);
    const [node]=detectConnectedStreetIntersections(zones,true), initial=result.layout!;
    const original=cornersFor(initial);
    expect(original).toHaveLength(4);
    const owner=zones.find(z=>z.id===initial.surfaceZoneId)!;
    owner.properties={...owner.properties,junction_corner_settings:{[node.id]:{[original[0].key]:{radius:1,vehicle:'bus'}}}};
    const layout=resolveStreetJunctionLayout(node,JSON.parse(JSON.stringify(zones)))!;
    const corners=cornersFor(layout);
    expect(corners[0].radius).toBeCloseTo(1);
    expect(corners.slice(1)).toEqual(original.slice(1));
    expect(sweptPreview(corners[0],layout,'bus').steeringLimit).toBe(true);
    for(const c of corners)for(const [u,v] of c.arc){
      expect(Math.hypot(u+(layout.shear??0)*v-c.origin[0],v-c.origin[1])).toBeCloseTo(c.radius,5);
    }
    const g=buildSectionJunctionGeometry(layout);
    expect(g.cycleCrossings.getAttribute('position').count).toBeGreaterThan(0);
    expect(g.curbRamps.getAttribute('position').count).toBeGreaterThan(0);
    Object.values(g).forEach(mesh=>mesh.dispose());
  });
});
