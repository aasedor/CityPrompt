import { Camera, Color, Light, Mesh, Object3D, Raycaster, Scene, Vector2, Vector3 } from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import type { SiteZone } from '@/types';
import {
  DIRECT_3D_CAPTURE_CONTEXT_KEY, getDirect3DProposalRole, isExcludedFromDirect3DCapture,
} from './direct3dCapture';

const RAD = Math.PI / 180;
const groundFields = [
  'terrain_height', 'terrain_height_m', 'terrainElevation', 'terrainHeight', 'ground_elevation_m', 'elevation_m',
  'terrain_edge_profile', 'park_terrain', 'survey_ground',
];

/** Rebuild the same native assets from their saved horizontal plan and authored
 * relative elevations. Legacy picked levels and measured profiles have no
 * authored provenance. Never modify the saved rows used by the editor. */
export function authoredMediaZones(zones: SiteZone[]): SiteZone[] {
  return zones.map(zone => {
    const properties: NonNullable<SiteZone['properties']> = { ...zone.properties, terrain_elevation_m: 0 };
    for (const key of groundFields) delete properties[key];
    if (zone.zone_type === 'site_boundary') {
      properties.terrain_strategy = null;
      properties.community_3d_mask_existing_tiles = true;
    }
    return { ...zone, coordinates: zone.coordinates.map(([lng, lat]) => [lng, lat]), properties };
  });
}

/** Express the chosen view relative to the site. Its display anchor only
 * translates the camera. Every exported model and route uses zero grade. */
export function mediaCameraFromView(camera: Camera, [lng, lat]: [number, number], displayHeight: number): Camera {
  const origin = WGS84_ELLIPSOID.getCartographicToPosition(lat * RAD, lng * RAD, displayHeight, new Vector3());
  const flat = WGS84_ELLIPSOID.getCartographicToPosition(lat * RAD, lng * RAD, 0, new Vector3());
  const clone = camera.clone();
  clone.position.add(flat.sub(origin));
  clone.updateMatrixWorld(true);
  return clone;
}

/** The source camera already uses the flat media datum. No tile or display
 * elevation input is available to this projection. */
export function projectMediaPoint(camera: Camera, x: number, y: number): { lngLat: [number, number]; height: number } | null {
  const raycaster = new Raycaster();
  raycaster.setFromCamera(new Vector2(x, y), camera);
  const hit = WGS84_ELLIPSOID.intersectRay(raycaster.ray, new Vector3());
  if (!hit) return null;
  const point = WGS84_ELLIPSOID.getPositionToCartographic(hit, {} as {lat: number; lon: number; height: number});
  return { lngLat: [point.lon / RAD, point.lat / RAD], height: 0 };
}

export function makeMediaScene(editor: Scene, streetLighting: boolean): Scene {
  const scene = new Scene();
  scene.userData.streetLighting = streetLighting;
  scene.background = streetLighting ? new Color('#cfdae4') : editor.background instanceof Color ? editor.background.clone() : new Color('#dbeafe');
  scene.environment = editor.environment;
  scene.environmentIntensity = editor.environmentIntensity;
  if (!streetLighting) {
    scene.fog = editor.fog?.clone() ?? null;
    for (const child of editor.children) if (child instanceof Light) scene.add(child.clone());
  }
  return scene;
}

/** Apply an allowlist to each actual draw, including semantic passes and raw
 * encoder checkpoints. Helpers and context embedded in authored asset groups
 * are excluded too. A failed render cannot leave the prior visibility changed. */
export function withMediaVisibility<T>(scene: Scene, draw: () => T): T {
  const hidden: Object3D[] = [];
  scene.traverseVisible(object => {
    const renderable = object as Mesh & { isLine?: boolean; isSprite?: boolean; isPoints?: boolean };
    if (object.userData.sceneRole === 'existing' || object.userData[DIRECT_3D_CAPTURE_CONTEXT_KEY]
      || isExcludedFromDirect3DCapture(object)
      || ((renderable.isMesh || renderable.isLine || renderable.isSprite || renderable.isPoints) && !getDirect3DProposalRole(object))) {
      hidden.push(object);
      object.visible = false;
    }
  });
  const restore = () => { for (const object of hidden) object.visible = true; };
  try {
    const result = draw();
    if (result instanceof Promise) return result.finally(restore) as T;
    restore();
    return result;
  } catch (error) {
    restore();
    throw error;
  }
}
