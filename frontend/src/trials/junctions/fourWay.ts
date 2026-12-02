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
export const profiles: TrialProfile[] = [...pilots, ...manual.filter(row =>
  row.variantId.endsWith('_manual_v1') && (row.archetypeId.startsWith('calgary_arterial_') ||
    row.archetypeId === 'calgary_collector')).map(row => ({
    id: row.variantId, title: row.title, sourceArchetypeId: row.archetypeId, widthM: row.widthM
  }))];
function approach(profile: TrialProfile, degrees: number, id: string) {
  const angle = degrees * Math.PI / 180;
  const route = [-60, 60].map(d => ({ x: d * Math.cos(angle), y: d * Math.sin(angle) }));
  const line = route.map(p => [-114 + p.x / metersPerDegLon(51), 51 + p.y / METERS_PER_DEG_LAT]);
  const zone: SiteZone = { id, project_id: 'four-way-study', color: '#777777', sort_order: 0,
    created_at: '2026-12-02T00:00:00Z', updated_at: '2026-12-02T00:00:00Z', zone_type: 'road', coordinates: bufferLineToPolygon(line, profile.widthM),
    properties: { width: profile.widthM, road_archetype_id: profile.sourceArchetypeId,
      road_selected_variant_id: profile.id, plan_centerline: line,
      ...(profile.id.endsWith('_manual_v1') ? { pick_place_street_section: profile.id, junction_preview_candidate: true } : {}) } };
  return { zone, route };
}
export function classify(a: TrialProfile, b: TrialProfile, angle: number) {
  const approaches = [approach(a, 0, 'a'), approach(b, angle, 'b')];
  const zones = approaches.map(s => s.zone);
  const nodes = detectConnectedStreetIntersections(zones, true);
  const node = nodes.length === 1 && nodes[0].armCount === 4 ? nodes[0] : undefined;
  const layout = node && resolveStreetJunctionLayout(node, zones);
  const status = layout ? 'Four-way surface' : node ? 'Node only' : 'No four-way node';
  return { approaches, layout, status };
}
export function fourWayModel(result: ReturnType<typeof classify>) {
  const group = new Group();
  const add = (geometry: BufferGeometry, color: string, name: string) => {
    if (!geometry.getAttribute('position')?.count) { geometry.dispose(); return; }
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ color, side: DoubleSide }));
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
  const colors = { cycleCrossings:'#598e80', pavement: '#51565a', sidewalks: '#c7bfb0', curbs: '#aaa9a3', promenadePaving: '#b8ad9c',
    crosswalks: '#f8f6ef', tactilePads: '#deb559', curbRamps: '#cabfb1' };
  for (const [key, geometry] of Object.entries(buildSectionJunctionGeometry(result.layout)))
    add(geometry, colors[key as keyof typeof colors], key);
  return group;
}
