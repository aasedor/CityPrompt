import { Box3, Group, Vector3, type Object3D } from 'three';
import type { Building, SiteZone } from '@/types';
import { computeFootprintFrame, computeModelPlacement } from '@/components/viewer/globe/buildingPlacement';
import {
  computeLegoStackBaseLift, computeLegoStackYaw, extractLegoRecipe, extractPlannedMassing, legoInstanceTransform,
} from '@/components/viewer/globe/legoGlobePlacement';
import { prepareBuildingOnlyScene } from '@/features/legoAssembly/buildingOnlyScene';
import { authoredHomePlotFrame, preservesAuthoredPlotAxes } from '@/features/legoAssembly/detachedPlot';
import { centreNativeClayClone, isNativeClayPlan } from '@/features/legoAssembly/nativeClayPlacement';
import { rectangleDimensions } from '@/features/pickPlace/geometry';
import { nativeBuildingUrl } from '@/features/pickPlace/nativeBuildingContract';
import { isLocalTeachingBuilding } from '@/features/pickPlace/nativeBuildingRouting';
import { footprintMesh, hasMesh, metricGroup, openGlbRing, type GlbProjector } from './glbGeometry';
import { GlbAssetError, type GlbModelLoader } from './glbModels';

const degreesToRadians = Math.PI / 180;

function positive(...values: unknown[]): number | undefined {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) return number;
  }
}

export interface GlbPlacementResult {
  object: Object3D | null;
  reason?: string;
}

export function assetFailure(error: unknown): string {
  return error instanceof GlbAssetError ? error.message : 'The saved model could not be read as supported GLB geometry.';
}

export async function buildGlbBuilding(
  building: Building | undefined, zone: SiteZone | undefined, project: GlbProjector, load: GlbModelLoader,
): Promise<GlbPlacementResult> {
  const ownerRing = openGlbRing(zone?.coordinates);
  const ring = ownerRing.length >= 3 ? ownerRing : openGlbRing(building?.footprint_coordinates);
  const properties = zone?.properties;
  const recipe = building && extractLegoRecipe(building);
  const storedMassing = building && extractPlannedMassing(building);
  const native = zone && nativeBuildingUrl(zone);
  const claimedModel = Boolean(native || recipe || building?.specifications?.legoAssembly || building?.model_url
    || building?.lod_urls?.['0'] || (zone && isLocalTeachingBuilding(zone))
    || properties?.pick_place_asset || properties?.development_archetype_id || zone?.building_id);
  let reason = claimedModel ? 'No usable saved model or complete assembly was available.' : undefined;

  try {
    if (native) {
      if (ring.length !== 4) throw new GlbAssetError('The saved native building placement has no valid rectangular footprint.');
      const dimensions = rectangleDimensions(ring);
      const [east, north] = project(dimensions.center);
      const group = metricGroup(east, north, dimensions.degrees * degreesToRadians);
      const source = await load({ url: native, projectId: zone?.project_id });
      const geometry = prepareBuildingOnlyScene(source, native, zone?.properties).clone;
      if (!hasMesh(geometry)) throw new GlbAssetError('The saved building contains no authored mesh geometry.');
      group.add(centreNativeClayClone(geometry));
      return { object: group };
    }

    const frame = computeFootprintFrame(ring);
    if (building && frame && (recipe || building.lod_urls?.['0'] || building.model_url)) {
      const [east, north] = project([frame.centroidLng, frame.centroidLat]);
      const [offsetEast, offsetNorth] = frame.rectCenterLocal;
      const rotation = Number.isFinite(building.rotation_degrees) ? building.rotation_degrees : undefined;
      const group = metricGroup(east + offsetEast, north + offsetNorth);
      if (recipe) {
        const nativeScale = isNativeClayPlan(recipe);
        const plot = preservesAuthoredPlotAxes(properties) ? authoredHomePlotFrame(ring) : undefined;
        group.rotation.y = plot ? plot.yawRad + (rotation ?? 0) * degreesToRadians
          : computeLegoStackYaw(frame.bearingRad, recipe.target, rotation);
        const stack = new Group();
        const modules = await Promise.all(recipe.instances.map(async instance => {
          const source = await load({ url: instance.model_url, projectId: building.project_id });
          const geometry = prepareBuildingOnlyScene(source, instance.model_url, zone?.properties).clone;
          if (!hasMesh(geometry)) throw new GlbAssetError('A saved building assembly module has no authored mesh geometry.');
          const model = nativeScale ? centreNativeClayClone(geometry) : geometry;
          const bounds = new Box3().setFromObject(nativeScale ? model : source, true);
          const transform = legoInstanceTransform(instance);
          if (transform.scale.some(value => value === 0)) throw new GlbAssetError('A saved building assembly module has an invalid scale.');
          const part = new Group();
          part.position.fromArray(transform.position);
          part.rotation.y = transform.rotationYRad;
          part.scale.fromArray(transform.scale);
          part.add(model);
          return { part, extent: { positionY: transform.position[1], scaleY: transform.scale[1],
            boundsMinY: bounds.min.y, boundsMaxY: bounds.max.y } };
        }));
        stack.add(...modules.map(module => module.part));
        stack.position.y = computeLegoStackBaseLift(modules.map(module => module.extent));
        group.add(stack);
        return { object: group };
      }

      const url = building.lod_urls?.['0'] || building.model_url!;
      const source = await load({ url, projectId: building.project_id, buildingId: building.id });
      const geometry = prepareBuildingOnlyScene(source, url, zone?.properties).clone;
      if (!hasMesh(geometry)) throw new GlbAssetError('The saved building contains no authored mesh geometry.');
      const size = new Box3().setFromObject(geometry).getSize(new Vector3());
      const placement = computeModelPlacement(frame, size, building.height_meters, rotation);
      if (!placement || !Number.isFinite(placement.yawRad)) throw new GlbAssetError('The saved model could not fit its building footprint.');
      group.scale.setScalar(placement.scale);
      group.rotation.y = placement.yawRad;
      group.add(centreNativeClayClone(geometry));
      return { object: group };
    }
  } catch (error) {
    reason = assetFailure(error);
  }

  const floorCount = positive(properties?.floors, properties?.floor_count, building?.floor_count);
  const floorHeight = positive(properties?.floor_height, building?.floor_height_meters) ?? 3;
  const height = positive(properties?.height, storedMassing?.height_meters, recipe?.assembled_height_m,
    building?.height_meters, floorCount && floorCount * floorHeight);
  if (!height) return { object: null, reason: reason ?? 'No saved model or usable building height was available.' };
  const object = footprintMesh(ring, project, zone?.color || '#8b8580', height);
  return { object, reason: object ? (reason && 'Footprint massing used. ' + reason) : 'No usable building footprint was available.' };
}
