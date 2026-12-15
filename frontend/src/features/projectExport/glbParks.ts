import { BoxGeometry, Color, Mesh, MeshStandardMaterial } from 'three';
import type { SiteZone } from '@/types';
import { validDesign } from '../designCreator/design';
import { placedParkFrame } from '../designCreator/parkFrame';
import { designModel } from '../designCreator/geometry';
import { rectangleDimensions } from '../pickPlace/geometry';
import { hasNativePark, nativeParkFitProblem, readNativePark } from '@/features/parks/nativeParkRegistry';
import { STEP_FREE_PARK_LIFTS } from '@/features/parks/stepFreeParkAccess';
import { nativeStreetGroundCells } from '@/components/viewer/globe/nativeStreetProgram';
import { getDerivedParkAccess } from '@/components/viewer/globe/parkAccessConnections';
import { assetFailure, type GlbPlacementResult } from './glbBuildings';
import { footprintMesh, hasMesh, metricGroup, validMapPoint, type GlbProjector } from './glbGeometry';
import { GlbAssetError, type GlbModelLoader } from './glbModels';

export async function buildGlbPark(zone: SiteZone, project: GlbProjector, load: GlbModelLoader): Promise<GlbPlacementResult> {
  const properties = zone.properties;
  const design=properties?.studio_design;
  if (zone.coordinates.length>=3 && validDesign(design) && design.kind==='park') {
    const parcel=placedParkFrame(zone.coordinates,properties?.studio_park_outline);
    if (!parcel && (properties?.studio_park_outline || zone.coordinates.length<4)) throw new Error('Check the saved park outline.');
    const {center,degrees}=parcel??rectangleDimensions(zone.coordinates);
    const [east,north]=project([center[0],center[1]]);
    const root=metricGroup(east,north,degrees*Math.PI/180);
    root.add(designModel(design,parcel));
    return {object:root};
  }
  const native = readNativePark(zone);
  let reason: string | undefined;
  if (hasNativePark(zone)) {
    reason = nativeParkFitProblem(zone) ?? undefined;
    if (native && !reason) {
      const { layout, selection } = native;
      const { frame } = selection;
      const [east, north] = project([frame.longitude, frame.latitude]);
      const root = metricGroup(east, north, frame.yaw);
      try {
        if (layout.mode === 'native_assembly') {
          if (!layout.assets.assembly) throw new GlbAssetError('The park assembly model is unavailable.');
          const model = await load(layout.assets.assembly);
          model.position.y -= layout.gradeDatumM ?? 0;
          root.add(model);
        } else {
          for (const cell of nativeStreetGroundCells(layout.widthM, layout.depthM, layout.surfaceRegions)) {
            const material = cell.material === 'grass' ? 'grass' : 'paving';
            const color = new Color(...layout.surfacePalette[material] as [number, number, number]);
            const surface = new Mesh(new BoxGeometry(cell.width, 0.08, cell.depth), new MeshStandardMaterial({ color, roughness: 0.86 }));
            surface.position.set(cell.x, -0.04, -cell.y);
            root.add(surface);
          }
          const parts = await Promise.all(layout.placements.map(async placement => {
            const asset = layout.assets[placement.asset as keyof typeof layout.assets];
            if (!asset) throw new GlbAssetError('A required park module is unavailable.');
            const wrapper = metricGroup(placement.x, placement.y, placement.yaw, placement.z);
            wrapper.scale.setScalar(placement.scale);
            wrapper.add(await load(asset));
            return wrapper;
          }));
          root.add(...parts);
        }
        if (!hasMesh(root)) throw new GlbAssetError('The saved park contains no authored mesh geometry.');
        const missing = [
          STEP_FREE_PARK_LIFTS[layout.variantId] && 'lift structures',
          getDerivedParkAccess(zone)?.connections.length && 'automatically derived street connections',
        ].filter(Boolean);
        return { object: root, reason: missing.length ? 'Native park exported without ' + missing.join(' or ') + '.' : undefined };
      } catch (error) {
        reason = assetFailure(error);
      }
    }
  } else if (properties?.green_space_archetype_id || properties?.pick_place_flexible_park || properties?.park_terrain
    || properties?.public_realm_lego || properties?.public_realm_fallback || properties?.validation_native_url) {
    reason = 'The saved park uses a legacy or procedural layout without a standalone native assembly.';
  }

  const holes = Array.isArray(properties?.park_exclusion_rings)
    ? properties.park_exclusion_rings.filter(ring => Array.isArray(ring) && ring.every(validMapPoint)) : [];
  const object = footprintMesh(zone.coordinates, project, zone.color || '#5f7d4e', undefined, holes);
  return { object, reason: object ? (reason && 'Park footprint used. ' + reason) : 'No usable park footprint was available.' };
}
