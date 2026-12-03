import catalogue from '@/data/streetPathArchetypes.json';
import {catalogueTreatment} from '@/components/viewer/globe/catalogueJunctionPolicy';
import manual from '@/data/streetManual.json';
import pilots from '@/data/nativeStreetPilots.json';
import type { SiteZone } from '@/types';
import { bufferLineToPolygon } from '@/utils/roadGeometry';
import { metersPerDegLon, METERS_PER_DEG_LAT } from '@/components/viewer/mapEngine/geoUtils';
import { detectConnectedStreetIntersections } from '@/components/viewer/globe/streetGraphIntersections';
import { resolveStreetJunctionLayout, buildSectionJunctionGeometry, clipStreetGeometryOutsideJunction } from '@/components/viewer/globe/streetJunctionGeometry';
import { resolvePilotStreetSectionProfile } from '@/components/viewer/globe/streetSectionProfiles';
import { STREET_DETAIL_3D } from '@/data/streetGeometryParams';
import { PUBLIC_REALM_STREET_MARKING_LIFT_METERS as markingHeight } from '@/components/viewer/globe/publicRealmDepthPolicy';
import { buildDashGeometry, buildRibbonBandGeometry } from '@/components/viewer/globe/streetMesh3D';
import { Group, Mesh, MeshStandardMaterial, DoubleSide, type BufferGeometry } from 'three';

type TrialProfile = Pick<typeof pilots[number], 'sourceArchetypeId' | 'id' | 'title' | 'widthM'>;
export const profiles: TrialProfile[] = [...pilots, ...manual.map(row=>({
    id:row.variantId,title:row.title,sourceArchetypeId:row.archetypeId,widthM:row.widthM
  })), ...catalogue.archetypes.filter(row=>catalogueTreatment(row)==='at grade').map(row=>({
    id:row.variants[0]?.id ?? row.id,title:row.title+' (catalogue)',sourceArchetypeId:row.id,widthM:row.typicalWidth_m
  })).filter(row=>!pilots.some(p=>p.id===row.id) && !manual.some(m=>m.variantId===row.id))];
const representativeIds=new Set(profiles.map(p=>p.id));
export const selectableProfiles=[...profiles,...catalogue.archetypes.filter(row=>catalogueTreatment(row)==='at grade')
  .flatMap(row=>row.variants.filter(v=>!representativeIds.has(v.id)).map(v=>({
    id:v.id,title:row.title+' · '+v.label,sourceArchetypeId:row.id,widthM:row.typicalWidth_m
  })))];
function approach(profile: TrialProfile, degrees: number, id: string, reach:number, stem=false, offset=0) {
  const angle = degrees * Math.PI / 180;
  const route = [stem ? 0 : -reach-offset,reach-offset].map(d => ({ x: d * Math.cos(angle), y: d * Math.sin(angle) }));
  const line = route.map(p => [-114 + p.x / metersPerDegLon(51), 51 + p.y / METERS_PER_DEG_LAT]);
  const zone: SiteZone = { id, project_id: 'four-way-study', color: '#777777', sort_order: 0,
    created_at: '2026-12-02T00:00:00Z', updated_at: '2026-12-02T00:00:00Z', zone_type: 'road', coordinates: bufferLineToPolygon(line, profile.widthM),
    properties: { width: profile.widthM, road_archetype_id: profile.sourceArchetypeId,
      road_selected_variant_id: profile.id, plan_centerline: line,
      ...(manual.some(m=>m.variantId===profile.id) ? { pick_place_street_section: profile.id, junction_preview_candidate: true } : {}) } };
  return { zone, route };
}
export function classify(a: TrialProfile, b: TrialProfile, angle: number, arms:3|4=4, hostStation?:number) {
  const reach = Math.max(60,(a.widthM+b.widthM+12)/Math.max(.001,Math.abs(Math.sin(angle*Math.PI/180))));
  const approaches = [approach(a, 0, 'a',hostStation===undefined?reach:120,false,hostStation??0), approach(b, angle, 'b',hostStation===undefined?reach:90,arms===3)];
  const zones = approaches.map(s => s.zone);
  const nodes = detectConnectedStreetIntersections(zones, true);
  const node = nodes.length === 1 && nodes[0].armCount === arms ? nodes[0] : undefined;
  const layout = node && resolveStreetJunctionLayout(node, zones);
  const status = layout ? (arms===3?'T surface':'Four-way surface') : node ? 'Node only' : (arms===3?'No T-junction node':'No four-way node');
  return { approaches, layout, status };
}
export function fourWayModel(result: ReturnType<typeof classify>) {
  const group = new Group();
  const add = (geometry: BufferGeometry, color: string, name: string) => {
    if (!geometry.getAttribute('position')?.count) { geometry.dispose(); return; }
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ color, side: DoubleSide, vertexColors: geometry.hasAttribute('color') }));
    mesh.name = name;
    group.add(mesh);
  };
  if (!result.layout) return group;
  for (const { zone, route } of result.approaches) {
    const profile = resolvePilotStreetSectionProfile(zone)!;
    for (const band of profile.bands) {
      const source = buildRibbonBandGeometry(route, band.startM, band.endM, band.liftM);
      if (!source) continue;
      add(clipStreetGeometryOutsideJunction(source, result.layout), band.color, band.label);
      source.dispose();
    }
    const pilot=pilots.find(p=>p.id===zone.properties?.road_selected_variant_id);
    if(pilot?.program?.adapter==='showcase-tram-v1'){
      for(const rail of pilot.program.details.filter(d=>d.material==='metal' && d.z<1 && d.depth>=pilot.fixtureLengthM)){
        const geometry=buildRibbonBandGeometry(route,rail.x-rail.width/2,rail.x+rail.width/2,.12);
        if(geometry)add(geometry,'#b2b7bb','Tram rail');
      }
    }
    for (const marking of profile.markings) {
      const source = marking.dashed ? buildDashGeometry(route, { ...STREET_DETAIL_3D,
        dashLength_m: 3, dashGap_m: 5, dashWidth_m: marking.widthM, dashLift_m: markingHeight
      }, undefined, marking.offsetM) : buildRibbonBandGeometry(route, marking.offsetM - marking.widthM / 2,
        marking.offsetM + marking.widthM / 2, markingHeight);
      if (!source) continue;
      add(clipStreetGeometryOutsideJunction(source, result.layout), marking.color, 'Lane marking');
      source.dispose();
    }
  }
  const colors = { cycleCrossings:'#ffffff', cycleMarkings:'#f8f6ef', pavement: '#51565a', sidewalks: '#c7bfb0', curbs: '#aaa9a3', promenadePaving: '#b8ad9c',
    crosswalks: '#f8f6ef', tactilePads: '#deb559', curbRamps: '#cabfb1' };
  for (const [key, geometry] of Object.entries(buildSectionJunctionGeometry(result.layout)))
    add(geometry, colors[key as keyof typeof colors], key);
  return group;
}
