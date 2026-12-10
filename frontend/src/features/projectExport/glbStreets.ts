import { Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3, type BufferGeometry } from 'three';
import type { SiteZone } from '@/types';
import { STREET_DETAIL_3D } from '@/data/streetGeometryParams';
import { readCustomSection, finishes } from '@/features/pickPlace/customStreetSection';
import { buildBlock } from '@/features/pickPlace/sectionBlockMesh';
import { effectiveRoadWidth, extractRenderableStreetCenterline } from '@/utils/roadGeometry';
import { detectConnectedStreetIntersections } from '@/components/viewer/globe/streetGraphIntersections';
import { resolvePilotStreetSectionProfile } from '@/components/viewer/globe/streetSectionProfiles';
import {
  buildCurbBandGeometry, buildDashGeometry, buildOffsetCurbGeometry, buildParkingStallMarkingGeometry,
  buildRibbonBandGeometry, buildSharrowGeometry, densifyPolyline,
} from '@/components/viewer/globe/streetMesh3D';
import { buildNativeStreetProgram } from '@/components/viewer/globe/nativeStreetProgram';
import { bridgeGroundApproachMesh } from '@/components/viewer/globe/bridgeGroundApproachMesh';
import { proposedRoadDeckHeight, roadBridgeSection } from '@/components/viewer/globe/roadBridgeAccess';
import { METERS_PER_DEG_LAT, metersPerDegLon } from '@/components/viewer/mapEngine/geoUtils';
import { nativeStreetLocalRouteProblem, nativeStreetPilotForZone, placeNativeStreetModules } from '@/components/viewer/globe/nativeStreetPilot';
import { instanceStreetModule } from '@/components/viewer/globe/nativeStreetInstances';
import {
  buildSectionJunctionGeometry, clipStreetGeometryOutsideJunction, resolveStreetJunctionLayout,
  streetJunctionContainsPoint, streetJunctionOverlapsFootprint,
} from '@/components/viewer/globe/streetJunctionGeometry';
import { PUBLIC_REALM_STREET_MARKING_LIFT_METERS } from '@/components/viewer/globe/publicRealmDepthPolicy';
import { assetFailure, type GlbPlacementResult } from './glbBuildings';
import { buildGlbFixedPublicRealm } from './glbFixedPublicRealm';
import { enuMesh, footprintMesh, hasMesh, metricGroup, validMapPoint, type GlbProjector } from './glbGeometry';
import { GlbAssetError, type GlbModelLoader } from './glbModels';

const junctionColors = {
  pavement: '#51575a', sidewalks: '#c4bcb0', curbs: '#bdb7ad', crosswalks: '#f5f3e6',
  curbRamps: '#a6a095', tactilePads: '#efb84c', cycleCrossings: '#6f8570', cycleMarkings: '#eceee7',
  promenadePaving: '#bcae98',
};

export function buildFlatJunctions(roads: SiteZone[], project: GlbProjector) {
  return detectConnectedStreetIntersections(roads).map(node => {
    const layout = resolveStreetJunctionLayout(node, roads);
    const [east, north] = project([node.longitude, node.latitude]);
    const group = metricGroup(east, north);
    group.name = 'Street junction';
    group.userData.objectId = node.id;
    if (layout) {
      const parts = buildSectionJunctionGeometry(layout);
      for (const name of Object.keys(parts) as Array<keyof typeof parts>) {
        const mesh = enuMesh(parts[name], junctionColors[name], name);
        if (mesh) group.add(mesh);
      }
    }
    return { node, layout, east, north, group };
  });
}

type FlatJunction = ReturnType<typeof buildFlatJunctions>[number];

/** Build rigid source modules in their authored ENU metric. Survey projection
 * can lengthen Calgary's near-maximum steel span past its locked envelope.
 * Transform the finished geometry into the export grid, sharing the projected
 * abutments with the ramp mesh. No sampled elevation enters this transform. */
function roadBridgeExportFrame(zone: SiteZone, project: GlbProjector) {
  if (!roadBridgeSection(zone.properties?.road_selected_variant_id)) return null;
  const line = extractRenderableStreetCenterline(zone);
  if (line.length !== 2) return null;
  const [a, b] = line;
  const sx = metersPerDegLon((a[1] + b[1]) / 2);
  const east = (b[0] - a[0]) * sx, north = (b[1] - a[1]) * METERS_PER_DEG_LAT;
  const length = Math.hypot(east, north);
  if (!length) return null;
  const start = project(a), end = project(b);
  const side = project([a[0] + north / length / sx, a[1] - east / length / METERS_PER_DEG_LAT]);
  const matrix = new Matrix4().makeBasis(new Vector3(side[0] - start[0], 0, start[1] - side[1]),
    new Vector3((end[0] - start[0]) / length, 0, (start[1] - end[1]) / length), new Vector3(0, 1, 0));
  matrix.setPosition(start[0], 0, -start[1]);
  return { matrix, stations: densifyPolyline([{x:0,y:0}, {x:0,y:length}], STREET_DETAIL_3D.stationStep_m) };
}

export async function buildGlbStreet(
  zone: SiteZone, project: GlbProjector, load: GlbModelLoader, junctions: FlatJunction[],
): Promise<GlbPlacementResult> {
  const connected = junctions.filter(({ node }) => node.zoneIds.includes(zone.id));
  const warnings: string[] = [];
  if (connected.some(({ layout }) => !layout)) warnings.push('A legacy junction has no authored section surface in GLB.');

  try {
    const fixed = await buildGlbFixedPublicRealm(zone, project, load);
    if (fixed) {
      if (connected.length) warnings.push('Fixed street sections retain their geometry without the native junction trim.');
      return { object: fixed, reason: warnings.join(' ') || undefined };
    }
    const points = extractRenderableStreetCenterline(zone).filter(validMapPoint).map(project).map(([x, y]) => ({ x, y }));
    if (points.length < 2 || !points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) {
      throw new GlbAssetError('No usable street centreline was available.');
    }
    const stations = densifyPolyline(points, STREET_DETAIL_3D.stationStep_m);
    const group = new Group();
    const trim = (geometry: BufferGeometry) => {
      let result: BufferGeometry | null = geometry;
      for (const { layout, east, north } of connected) {
        if (!layout || !result) continue;
        const next = clipStreetGeometryOutsideJunction(result, layout, east, north);
        if (result !== geometry && next !== result) result.dispose();
        result = next;
      }
      return result;
    };
    const surface = (geometry: BufferGeometry | null, color: Color | string, name: string) => {
      const trimmed = geometry ? trim(geometry) : null;
      if (trimmed !== geometry) geometry?.dispose();
      const mesh = enuMesh(trimmed, color, name);
      if (mesh) group.add(mesh);
    };

    const custom = readCustomSection(zone.properties);
    if (custom) {
      const block = buildBlock(custom, stations, undefined, { trim, fixtureAllowed: p => !connected.some(
        ({ layout, east, north }) => layout && streetJunctionContainsPoint(layout, p.x - east, p.y - north, 2),
      ) });
      const fixtures = block.group.children.filter(node => node instanceof Group);
      fixtures.forEach(node => node.removeFromParent());
      if (fixtures.length) warnings.push('Custom street section geometry exported without its kit furnishings.');
      block.group.traverse(node => {
        const material = (node as Mesh<BufferGeometry, MeshStandardMaterial>).material;
        if (!material?.map) return;
        material.color.set(Object.values(finishes).find(finish => finish.label === material.name)?.color ?? '#c4bcb0');
        material.map = null;
      });
      block.group.rotation.x = -Math.PI / 2;
      group.add(block.group);
    } else {
      const pilot = nativeStreetPilotForZone(zone);
      const roadFrame = pilot && roadBridgeExportFrame(zone, project);
      const nativeStations = roadFrame?.stations ?? stations;
      const profile = resolvePilotStreetSectionProfile(zone);
      const width = profile?.metricWidthLocked ? profile.targetRowM ?? profile.rowM : effectiveRoadWidth(zone.properties);
      const sectionScale = profile ? width / profile.rowM : 1;

      if (pilot?.program) {
        const problem = nativeStreetLocalRouteProblem(pilot, nativeStations, zone.properties?.road_native_stops);
        if (problem) throw new GlbAssetError(problem);
        const approach = bridgeGroundApproachMesh(zone, { lng: 0, lat: 0 }, project);
        if (approach) {
          const mesh = enuMesh(approach, '#ffffff', 'Bridge ground approaches')!;
          mesh.material.vertexColors = true;
          group.add(mesh);
        }
        for (const { material, geometry } of buildNativeStreetProgram(
          pilot.program, pilot.widthM, pilot.fixtureLengthM, nativeStations, zone.properties?.road_native_stops,
        )) {
          const rgb = pilot.program.palette[material] as [number, number, number] | undefined;
          surface(geometry, rgb ? new Color(...rgb) : '#a6a09b', material);
        }
      } else if (profile) {
        for (const band of profile.bands) {
          if (band.sourceType === 'setback') continue;
          surface(buildRibbonBandGeometry(stations, band.startM * sectionScale, band.endM * sectionScale, band.liftM),
            band.color, band.label);
        }
      } else {
        surface(buildRibbonBandGeometry(stations, -width / 2, width / 2, 0.02), zone.color || '#51575a', 'Street surface');
      }

      if (profile && !roadFrame) {
        for (const marking of profile.markings) {
          const offset = marking.offsetM * sectionScale;
          const half = marking.widthM * sectionScale / 2;
          const geometry = marking.dashed ? buildDashGeometry(stations, {
            ...STREET_DETAIL_3D, dashLength_m: 3, dashGap_m: 5, dashWidth_m: half * 2,
            dashLift_m: PUBLIC_REALM_STREET_MARKING_LIFT_METERS,
          }, undefined, offset) : buildRibbonBandGeometry(stations, offset - half, offset + half, PUBLIC_REALM_STREET_MARKING_LIFT_METERS);
          surface(geometry, marking.color, 'Street marking');
        }
        if (profile.renderCurbs) surface(buildOffsetCurbGeometry(
          stations, profile.curbOffsetsM.map(offset => offset * sectionScale),
        ), '#bdb7ad', 'Curbs');
        if (profile.manualSection || profile.archetypeId === 'main_street_complete' || pilot?.id === 'student_main_street_v1') {
          for (const band of profile.bands.filter(band => band.kind === 'parking')) {
            surface(buildParkingStallMarkingGeometry(stations, band.startM * sectionScale, band.endM * sectionScale), '#e7e4d8', 'Parking markings');
          }
        }
        if (profile.archetypeId === 'main_street_complete') surface(buildSharrowGeometry(
          stations, profile.bands.filter(band => band.kind === 'motor').map(band => band.centerM * sectionScale),
        ), '#e7e4d8', 'Shared lane markings');
      } else if (!roadFrame) {
        surface(buildCurbBandGeometry(stations, width / 2), '#bdb7ad', 'Curbs');
        surface(buildDashGeometry(stations), '#e7e4d8', 'Centreline markings');
      }

      if (pilot) {
        const poses = placeNativeStreetModules(pilot, nativeStations, connected.map(({ node, layout, east, north }) => ({
          x: east, y: north, clearanceM: Math.max(node.axisAHalfWidthM, node.axisBHalfWidthM) + 4,
          ...(layout && { overlapsFootprint: (points: Array<{ x: number; y: number }>) => streetJunctionOverlapsFootprint(layout, points, east, north) }),
        })), zone.properties?.road_native_stops);
        const byUrl = new Map<string, typeof poses>();
        for (const pose of poses) {
          const selected = byUrl.get(pose.url) ?? [];
          selected.push(pose);
          byUrl.set(pose.url, selected);
        }

        // Bake only the instance transforms into ordinary shared meshes for
        // importers that don't implement EXT_mesh_gpu_instancing.
        const instances = new Group();
        const sourceDeck = pilot.program?.bridge?.deckHeightM ?? 0;
        if (roadFrame) {
          instances.matrix.copy(roadFrame.matrix);
          instances.matrix.elements[13] = proposedRoadDeckHeight(zone.properties, sourceDeck) - sourceDeck;
          instances.matrixAutoUpdate = false;
        } else instances.rotation.x = -Math.PI / 2;
        const modules = await Promise.all([...byUrl].map(async ([url, selected]) => {
          const kind = selected[0].kind;
          try {
            const source = new Group();
            source.add(await load({ url, sha256: selected[0].sha256 }));
            const instanced = instanceStreetModule(source, selected);
            const meshes = instanced.children.flatMap(mesh => {
              if (!(mesh instanceof InstancedMesh)) return [];
              return Array.from({ length: mesh.count }, (_, index) => {
                const placement = new Mesh(mesh.geometry, mesh.material);
                placement.name = kind;
                placement.matrixAutoUpdate = false;
                mesh.getMatrixAt(index, placement.matrix);
                return placement;
              });
            });
            return { meshes, warning: undefined };
          } catch (error) {
            return { meshes: [], warning: 'Street module ' + kind + ' omitted. ' + assetFailure(error) };
          }
        }));
        for (const module of modules) {
          instances.add(...module.meshes);
          if (module.warning) warnings.push(module.warning);
        }
        group.add(instances);
      } else if (profile && (profile.treeOffsetsM.length || zone.properties?.public_realm_lego)) {
        warnings.push('Procedural street furnishings and planting are represented by the street section geometry.');
      }
    }
    if (!hasMesh(group)) throw new GlbAssetError('The saved street produced no usable geometry.');
    return { object: group, reason: warnings.join(' ') || undefined };
  } catch (error) {
    const object = footprintMesh(zone.coordinates, project, zone.color || '#51575a');
    return { object, reason: (object ? 'Street footprint used. ' : '') + assetFailure(error) };
  }
}
