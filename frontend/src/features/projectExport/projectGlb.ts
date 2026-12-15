import { Group, Scene } from 'three';
import { bridgeLandingTerraces, bridgeStreetBankOffset } from '@/components/viewer/globe/bridgeBankTerraces';
import { terraceOffset } from '@/components/viewer/globe/terraceDefinition';
import type { Building, SiteZone } from '@/types';
import { groundSurfaceFor, isUnassignedGroundSurface } from '@/features/groundSurfaces/groundSurfaces';
import { benchContext, readBenchDetails, resolveBenches } from '@/features/parks/benchDetails';
import { DETAIL_CATALOGUE } from '@/features/parks/detailCatalogue';
import { PAVING_MATERIALS } from '@/features/parks/pavingSurfaces';
import { parkingLayout, parkingMarkingGeometry } from '@/features/parks/parkingLot';
import type { ProjectBench, ProjectDetails } from '@/features/parks/projectBenches';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { assetFailure, buildGlbBuilding, type GlbPlacementResult } from './glbBuildings';
import { buildGlbFixedPublicRealm } from './glbFixedPublicRealm';
import { enuMesh, footprintMesh, glbProjector, hasMesh, metricGroup, outlineMesh, validMapPoint } from './glbGeometry';
import { createGlbModelLoader, GlbAssetError } from './glbModels';
import { buildGlbPark } from './glbParks';
import { buildFlatJunctions, buildGlbStreet } from './glbStreets';

const categoryLabels = {
  site: 'Site boundaries', buildings: 'Buildings', parks: 'Parks', streets: 'Streets',
  ground: 'Ground surfaces', details: 'Placed details',
};
export type GlbExportCategory = keyof typeof categoryLabels;

export interface ProjectGlbInput {
  zones: readonly SiteZone[];
  buildings?: readonly Building[];
  details?: ProjectDetails;
  origin: [number, number];
}

export interface GlbExportNotice {
  id: string;
  label: string;
  category: GlbExportCategory;
  status: 'approximate' | 'omitted';
  reason: string;
}

export interface ProjectGlb {
  bytes: Uint8Array;
  counts: Record<GlbExportCategory, number>;
  notices: GlbExportNotice[];
}

interface PlacedDetail extends ProjectBench {
  variant: string;
}

/** Build a separate export scene solely from saved project data. A flat datum
 * removes any dependency on globe tiles, camera, terrain probes, or renderer. */
export async function buildProjectGlb(input: ProjectGlbInput): Promise<ProjectGlb> {
  if (!validMapPoint(input.origin)) throw new Error('The project does not have a valid export origin.');
  const zones = input.zones.filter(zone => !zone.id.startsWith('temp-'));
  const project = glbProjector(input.origin);
  const load = createGlbModelLoader();
  const scene = new Scene();
  scene.name = 'CityPrompt authored design';
  const root = new Group();
  root.name = 'Design in metres';
  root.userData = { originWgs84: input.origin, units: 'metres', axes: { x: 'east', y: 'up', z: 'south' }, groundDatumY: 0 };
  scene.add(root);
  const categories = Object.keys(categoryLabels) as GlbExportCategory[];
  const parents = new Map(categories.map(category => {
    const group = new Group();
    group.name = categoryLabels[category];
    return [category, group] as const;
  }));
  const counts = Object.fromEntries(categories.map(category => [category, 0])) as ProjectGlb['counts'];
  const notices: GlbExportNotice[] = [];
  const scheduled: Array<Promise<{ category: GlbExportCategory; id: string; label: string; result: GlbPlacementResult }>> = [];
  const add = (category: GlbExportCategory, id: string, label: string, result: GlbPlacementResult | Promise<GlbPlacementResult>) => {
    scheduled.push(Promise.resolve(result).then(value => ({ category, id, label, result: value })));
  };
  const attach = (category: GlbExportCategory, id: string, label: string, result: GlbPlacementResult) => {
    if (result.reason || !result.object) notices.push({
      id, label, category, status: result.object ? 'approximate' : 'omitted',
      reason: result.reason ?? 'No usable geometry was available.',
    });
    if (!result.object) return;
    // Source GLBs may contain tool metadata. Keep only identifiers generated
    // here, including for imported geometry and instanced modules.
    result.object.traverse(node => { node.userData = {}; });
    const item = new Group();
    item.name = label;
    item.userData = { objectId: id, category };
    item.add(result.object);
    parents.get(category)!.add(item);
    counts[category]++;
  };

  const buildings = input.buildings ?? [];
  const byId = new Map(buildings.map(building => [building.id, building]));
  const represented = new Set<string>();
  const roads = zones.filter(zone => zone.zone_type === 'road');
  const bridgeBanks = new Set(roads.flatMap(road => bridgeLandingTerraces(road, zones)).map(zone => zone.id));
  const junctions = buildFlatJunctions(roads.filter(zone => zone.coordinates.every(validMapPoint)), project);
  const details: PlacedDetail[] = [
    ...(input.details?.benches ?? []).map(bench => ({ ...bench, variant: 'timber-bench' })),
    ...(input.details?.trees ?? []),
    ...(input.details?.props ?? []),
  ];

  for (const zone of zones) {
    const label = zone.name || (typeof zone.properties?.label === 'string' && zone.properties.label) || zone.id;
    switch (zone.zone_type) {
      case 'site_boundary':
        add('site', zone.id, label, { object: outlineMesh(zone.coordinates, project, zone.color || '#a67c49') });
        break;
      case 'building':
      case 'residential':
        add('buildings', zone.id, label, buildGlbBuilding(byId.get(zone.building_id ?? ''), zone, project, load));
        if (zone.building_id) represented.add(zone.building_id);
        break;
      case 'road':
        add('streets', zone.id, label, buildGlbStreet(zone, project, load, junctions).then(result => {
          if (result.object) result.object.position.y += bridgeStreetBankOffset(zone, zones) ?? 0;
          return result;
        }));
        break;
      case 'green_space': {
        const park = buildGlbFixedPublicRealm(zone, project, load).then(
          fixed => fixed ? { object: fixed } : buildGlbPark(zone, project, load, zones),
          error => {
            const object = footprintMesh(zone.coordinates, project, zone.color || '#5f7d4e');
            return { object, reason: (object ? 'Park footprint used. ' : '') + assetFailure(error) };
          },
        );
        add('parks', zone.id, label, bridgeBanks.has(zone.id) ? park.then(result => {
          const height = terraceOffset(zone) ?? 0;
          const bank = footprintMesh(zone.coordinates, project, '#958c79', height);
          if (!bank || !result.object) return result;
          result.object.position.y += height;
          const group = new Group();
          group.add(bank, result.object);
          return { ...result, object: group };
        }) : park);
        if (zone.properties?.bench_details !== undefined) {
          const saved = readBenchDetails(zone.properties);
          if (saved && zone.coordinates.length >= 3 && zone.coordinates.every(validMapPoint)) {
            const context = benchContext(zone);
            details.push(...resolveBenches(zone, context).map(bench => {
              const [lng, lat] = context.toWorld(bench.point);
              return { id: bench.id, lng, lat, angle: bench.yaw * 180 / Math.PI, variant: 'timber-bench' };
            }));
          } else {
            add('details', zone.id + '-benches', label + ' benches', { object: null, reason: 'The saved park benches have an invalid placement record.' });
          }
        }
        break;
      }
      case 'development_area':
        if (zone.building_id) {
          add('buildings', zone.id, label, buildGlbBuilding(byId.get(zone.building_id), zone, project, load));
          represented.add(zone.building_id);
          break;
        }
        add('ground', zone.id, label, {
          object: footprintMesh(zone.coordinates, project, groundSurfaceFor(zone)?.color ?? (zone.color || '#afa699')),
          reason: isUnassignedGroundSurface(zone) ? 'The ground surface has no chosen finish.' : undefined,
        });
        break;
      case 'parking':
      case 'water':
        add('ground', zone.id, label, { object: footprintMesh(zone.coordinates, project, zone.color || '#7c9297') });
        break;
    }
  }
  for (const building of buildings) {
    if (represented.has(building.id)) continue;
    add('buildings', building.id, building.name || building.id, buildGlbBuilding(building, undefined, project, load));
  }
  for (const { node, group } of junctions) {
    if (group.children.length) add('streets', node.id, group.name, { object: group });
  }

  for (const detail of details) {
    const asset = DETAIL_CATALOGUE.find(candidate => candidate.id === detail.variant);
    if (!asset || !validMapPoint([detail.lng, detail.lat]) || !Number.isFinite(detail.angle)) {
      add('details', detail.id, asset?.label ?? detail.variant, {
        object: null, reason: asset ? 'The detail has no valid saved pose.' : 'The saved detail model is no longer in the catalogue.',
      });
      continue;
    }
    const model = load({ url: asset.url, sha256: asset.safety?.sha256 ?? asset.people?.sha256 }).then(source => {
      if (!hasMesh(source)) throw new GlbAssetError('The saved detail model contains no authored mesh geometry.');
      const [east, north] = project([detail.lng, detail.lat]);
      const position = metricGroup(east, north, detail.angle * Math.PI / 180, asset.datumLift ?? 0.084);
      const offset = new Group();
      if (asset.offset) offset.position.fromArray(asset.offset);
      offset.add(source);
      position.add(offset);
      const reason = asset.people ? 'The actor is a static model. Its saved action is not animated in GLB.'
        : asset.safety ? 'The detail is seated on the flat datum without the live street support height.' : undefined;
      return { object: position, reason };
    }).catch(error => ({ object: null, reason: assetFailure(error) }));
    add('details', detail.id, asset.label, model);
  }

  for (const paving of input.details?.surfaces ?? []) {
    const material = PAVING_MATERIALS[paving.material];
    const label = material?.label ?? 'Paving';
    const mesh = footprintMesh(paving.coordinates, project, material?.color ?? '#ada497');
    const group = new Group();
    let reason: string | undefined;
    if (mesh) {
      group.add(mesh);
      if (paving.parking) {
        const layout = parkingLayout(paving.coordinates.filter(validMapPoint).map(project), paving.parking);
        if (layout.problem) reason = layout.problem;
        const markings = enuMesh(parkingMarkingGeometry(layout), '#f2eedb', 'Parking markings');
        if (markings) group.add(markings);
        if (paving.parking.driveway) reason = [reason, 'The parking lot’s street driveway geometry is unavailable.'].filter(Boolean).join(' ');
      }
    }
    add('ground', paving.id, label, { object: mesh ? group : null, reason });
  }

  for (const item of await Promise.all(scheduled)) attach(item.category, item.id, item.label, item.result);
  for (const parent of parents.values()) if (parent.children.length) root.add(parent);
  const binary = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true });
  if (!(binary instanceof ArrayBuffer)) throw new Error('The 3D export did not produce a GLB.');
  return { bytes: new Uint8Array(binary), counts, notices };
}
