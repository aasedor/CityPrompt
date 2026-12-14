import {
  siteMaskFragmentDeclarations,
  siteMaskFragmentTest,
  UNIFORM_SITE_EDGES,
  UNIFORM_SITE_MASKS,
} from './siteMaskShader';
import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import type { SiteZone } from '@/types';
import {
  computeCentroid,
  METERS_PER_DEG_LAT,
  metersPerDegLon,
} from '../mapEngine/geoUtils';
import { normalizeTileMaskRing, pointInTileMaskRing } from './tileMaskGeometry';
import { validMapCleanupBoxes, type MapCleanupBox } from './mapCleanup';

// Large districts use the packed texture, bounded to 960 RGBA texels.
const MAX_SITE_MASKS = 96;
const MAX_SITE_EDGES = 768;
const SPATIAL_PATCH_STATE_KEY = '__cityPromptTileSpatialMaskPatch';
const DEG_TO_RAD = Math.PI / 180;

export interface TileSpatialMaskConfig {
  worldToLocal: THREE.Matrix4;
  /** Directed polygon edges; ranges preserve concave rings without a hull. */
  edges: THREE.Vector4[];
  maskRanges: THREE.Vector2[];
  maskCount: number;
  minHeight: number;
  maxHeight: number;
  cleanupCenters?: THREE.Vector4[];
  cleanupHalfSizes?: THREE.Vector3[];
  cacheKey: string;
}

/** Replacement footprints use true world-coordinate clipping. Unlike the
 * projected stencil volume, this never erases Google context that merely sits
 * behind a building or authored public-realm surface in the camera view. */
export function shouldUseSpatialTileMask(zone: SiteZone): boolean {
  return [
    'site_boundary',
    'building',
    'residential',
    'development_area',
    'road',
    'street',
    'path',
    'green_space',
    'park',
    'plaza',
    'parking',
  ].includes(zone.zone_type) && zone.coordinates.length >= 3;
}

interface SpatialPatchState {
  onBeforeCompile: THREE.Material['onBeforeCompile'];
  customProgramCacheKey: THREE.Material['customProgramCacheKey'];
  config: TileSpatialMaskConfig;
}

// Keep the uniform objects for the material's lifetime. Three may reuse a
// previously compiled program without calling onBeforeCompile after undo.
const spatialUniforms = new WeakMap<THREE.Material, Record<string, THREE.IUniform>>();
const siteMaskTextures = new WeakMap<TileSpatialMaskConfig, THREE.DataTexture>();

function getSiteMaskTexture(config: TileSpatialMaskConfig) {
  if (config.maskCount <= UNIFORM_SITE_MASKS && config.edges.length <= UNIFORM_SITE_EDGES) return null;
  const existing = siteMaskTextures.get(config);
  if (existing) return existing;

  // Two texels per ring hold its edge span and its bounding box. Follow them
  // with the four coordinates of each directed edge, in the existing order.
  const edgeOffset = config.maskCount * 2;
  const width = edgeOffset + config.edges.length;
  const data = new Float32Array(width * 4);
  config.maskRanges.forEach((range, index) => {
    const bounds = new THREE.Box2();
    for (let edgeIndex = range.x; edgeIndex < range.x + range.y; edgeIndex++) {
      const { x, y } = config.edges[edgeIndex];
      bounds.min.x = Math.min(bounds.min.x, x);
      bounds.min.y = Math.min(bounds.min.y, y);
      bounds.max.x = Math.max(bounds.max.x, x);
      bounds.max.y = Math.max(bounds.max.y, y);
    }
    const offset = index * 8;
    data.set([range.x, range.y], offset);
    data.set([bounds.min.x, bounds.min.y, bounds.max.x, bounds.max.y], offset + 4);
  });
  config.edges.forEach((edge, index) => edge.toArray(data, (edgeOffset + index) * 4));
  const texture = new THREE.DataTexture(data, width, 1, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;
  siteMaskTextures.set(config, texture);
  return texture;
}

export function disposeTileSpatialMaskData(config: TileSpatialMaskConfig) {
  siteMaskTextures.get(config)?.dispose();
  siteMaskTextures.delete(config);
}

function updateSpatialUniforms(material: THREE.Material, config: TileSpatialMaskConfig) {
  const texture = getSiteMaskTexture(config);
  const uniforms = spatialUniforms.get(material) ?? {};
  const values: Record<string, unknown> = {
    siteMaskWorldToLocal: config.worldToLocal,
    siteMaskEdges: texture ? [] : Array.from(
      { length: UNIFORM_SITE_EDGES }, (_, i) => config.edges[i] ?? new THREE.Vector4(),
    ),
    siteMaskRanges: texture ? [] : Array.from(
      { length: UNIFORM_SITE_MASKS }, (_, i) => config.maskRanges[i] ?? new THREE.Vector2(),
    ),
    siteMaskEdgeCount: config.edges.length,
    siteMaskData: texture,
    siteMaskTexelWidth: texture ? 1 / texture.image.width : 0,
    siteMaskCount: config.maskCount,
    siteMaskHeightRange: new THREE.Vector2(config.minHeight, config.maxHeight),
    mapCleanupCount: config.cleanupCenters?.length ?? 0,
    mapCleanupCenters: Array.from({ length: 4 }, (_, i) => config.cleanupCenters?.[i] ?? new THREE.Vector4()),
    mapCleanupHalfSizes: Array.from({ length: 4 }, (_, i) => config.cleanupHalfSizes?.[i] ?? new THREE.Vector3()),
  };
  for (const [key, value] of Object.entries(values)) {
    if (uniforms[key]) uniforms[key].value = value;
    else uniforms[key] = { value };
  }
  spatialUniforms.set(material, uniforms);
  return uniforms;
}

export function createTileSpatialMaskConfig(
  boundary: SiteZone,
  terrainHeight: number,
): TileSpatialMaskConfig | null {
  return createTileSpatialMaskSetConfig([boundary], terrainHeight);
}

/** Build one true world-coordinate clipping shader for several disjoint
 * replacement footprints. All polygons share one ENU frame, so the shader
 * needs only one world transform and can test the union without projected
 * stencil side walls. */
export function createTileSpatialMaskSetConfig(
  boundaries: readonly SiteZone[],
  terrainHeight: number,
  cleanup: readonly MapCleanupBox[] = [],
): TileSpatialMaskConfig | null {
  const usable = boundaries.filter(shouldUseSpatialTileMask);
  const boxes = validMapCleanupBoxes(cleanup).filter(box => box.enabled);
  if ((!usable.length && !boxes.length) || usable.length > MAX_SITE_MASKS || !Number.isFinite(terrainHeight)) return null;
  const allCoordinates = [...usable.flatMap((boundary) => boundary.coordinates), ...boxes.map(box => [box.lng, box.lat])];
  if (allCoordinates.some(([lng, lat]) => !Number.isFinite(lng) || !Number.isFinite(lat))) return null;
  const centroid = computeCentroid(allCoordinates);
  const mPerLon = metersPerDegLon(centroid[1]);
  const edges: THREE.Vector4[] = [];
  const maskRanges: THREE.Vector2[] = [];
  for (const boundary of usable) {
    const ring = normalizeTileMaskRing(boundary.coordinates.map(([lng, lat]) => ({
      x: (lng - centroid[0]) * mPerLon,
      y: (lat - centroid[1]) * METERS_PER_DEG_LAT,
    })));
    if (
      !ring
      || edges.length + ring.length > MAX_SITE_EDGES
    ) {
      return null;
    }
    const offset = edges.length;
    ring.forEach((point, index) => {
      const next = ring[(index + 1) % ring.length];
      edges.push(new THREE.Vector4(point.x, point.y, next.x, next.y));
    });
    maskRanges.push(new THREE.Vector2(offset, ring.length));
  }

  const localToWorld = new THREE.Matrix4();
  WGS84_ELLIPSOID.getEastNorthUpFrame(
    centroid[1] * DEG_TO_RAD,
    centroid[0] * DEG_TO_RAD,
    terrainHeight,
    localToWorld,
  );
  const worldToLocal = localToWorld.clone().invert();
  const cleanupCenters = boxes.map(box => {
    const position = new THREE.Vector3();
    WGS84_ELLIPSOID.getCartographicToPosition(box.lat * DEG_TO_RAD, box.lng * DEG_TO_RAD, box.altitude, position);
    position.applyMatrix4(worldToLocal);
    return new THREE.Vector4(position.x, position.y, position.z, box.yaw * DEG_TO_RAD);
  });
  const cleanupHalfSizes = boxes.map(box => new THREE.Vector3(box.width / 2, box.depth / 2, box.height / 2));
  // Google photogrammetry and the project terrain can differ by several dozen
  // metres because they do not always use the same vertical datum. World-space
  // fragment clipping does not create the projected side-wall artefacts of the
  // old stencil volume, so a generous band is both safe and more reliable.
  const minHeight = -120;
  const maxHeight = 180;
  const cacheKey = [
    'exact-polygon-v2',
    ...usable.map((boundary) => boundary.id),
    // Location is part of the mask identity even if a translated site's local
    // shape is unchanged. Reusing its old program otherwise keeps old uniforms.
    ...centroid.map((value) => value.toFixed(10)),
    terrainHeight.toFixed(2),
    ...maskRanges.flatMap((range) => [range.x, range.y]),
    ...edges.flatMap((edge) => [edge.x, edge.y, edge.z, edge.w].map((value) => value.toFixed(6))),
    ...boxes.map(box => JSON.stringify(box)),
  ].join(':');
  return {
    worldToLocal,
    edges,
    maskRanges,
    maskCount: maskRanges.length,
    minHeight,
    maxHeight,
    cleanupCenters,
    cleanupHalfSizes,
    cacheKey,
  };
}

export function isPointInsideSpatialMask(
  point: { x: number; y: number; z: number },
  config: TileSpatialMaskConfig,
): boolean {
  return (point.z >= config.minHeight
    && point.z <= config.maxHeight
    && config.maskRanges.some((range) => (
      pointInTileMaskRing(point, config.edges
        .slice(range.x, range.x + range.y)
        .map((edge) => ({ x: edge.x, y: edge.y })))
    ))) || (config.cleanupCenters ?? []).some((center, index) => {
      const dx = point.x - center.x, dy = point.y - center.y;
      const half = config.cleanupHalfSizes![index];
      return Math.abs(dx * Math.cos(center.w) + dy * Math.sin(center.w)) <= half.x
        && Math.abs(-dx * Math.sin(center.w) + dy * Math.cos(center.w)) <= half.y
        && Math.abs(point.z - center.z) <= half.z;
    });
}

export function materialForRayHit(hit: THREE.Intersection): THREE.Material | undefined {
  const material = (hit.object as THREE.Mesh).material;
  return Array.isArray(material) ? material[hit.face?.materialIndex ?? 0] : material;
}

/** Raycasts see uncropped tile triangles. Apply the material's current cut to the hit. */
export function isSpatiallyMaskedTileHit(hit: THREE.Intersection): boolean {
  const state = materialForRayHit(hit)?.userData[SPATIAL_PATCH_STATE_KEY] as SpatialPatchState | undefined;
  return Boolean(state && isPointInsideSpatialMask(hit.point.clone().applyMatrix4(state.config.worldToLocal), state.config));
}

export function patchMaterialForSpatialMask(
  material: THREE.Material,
  config: TileSpatialMaskConfig,
): void {
  let state = material.userData[SPATIAL_PATCH_STATE_KEY] as SpatialPatchState | undefined;
  if (!state) {
    state = {
      onBeforeCompile: material.onBeforeCompile,
      customProgramCacheKey: material.customProgramCacheKey,
      config,
    };
    material.userData[SPATIAL_PATCH_STATE_KEY] = state;
  }
  state.config = config;
  const uniforms = updateSpatialUniforms(material, config);

  const previousOnBeforeCompile = state.onBeforeCompile;
  const previousCacheKey = state.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    previousOnBeforeCompile.call(material, shader, renderer);
    // Three.js uploads GLSL vector arrays at their declared length. Supplying
    // only the active parcel edges leaves undefined entries and can lose the
    // WebGL context while flattening the uniform, so always pad to the fixed
    // shader capacity and use the count uniform to ignore the padding.
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform mat4 siteMaskWorldToLocal;\nvarying vec3 vSiteMaskLocalPosition;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vec4 siteMaskPosition = vec4(transformed, 1.0);
#ifdef USE_BATCHING
  siteMaskPosition = batchingMatrix * siteMaskPosition;
#endif
#ifdef USE_INSTANCING
  siteMaskPosition = instanceMatrix * siteMaskPosition;
#endif
vSiteMaskLocalPosition = (siteMaskWorldToLocal * modelMatrix * siteMaskPosition).xyz;`,
      );

    // MeshNormalMaterial has no <common> fragment chunk. Prefix declarations
    // so beauty, depth and normal variants all receive the same coverage test.
    const textureDefine = uniforms.siteMaskData.value ? '#define SITE_MASK_TEXTURE\n' : '';
    shader.fragmentShader = `${textureDefine}${siteMaskFragmentDeclarations}\n${shader.fragmentShader}`
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
${siteMaskFragmentTest}`,
      );
  };
  material.customProgramCacheKey = () => `${previousCacheKey.call(material)}|site-mask:${config.cacheKey}`;
  material.needsUpdate = true;
}

/** Capture depth/normal variants must apply the same spatial cut as beauty. */
export function inheritTileSpatialMask(source: THREE.Material, target: THREE.Material): void {
  const state = source.userData[SPATIAL_PATCH_STATE_KEY] as SpatialPatchState | undefined;
  if (state) patchMaterialForSpatialMask(target, state.config);
}

/** CPU visibility checks must discard the same source fragments as beauty. */
export function isWorldPointSpatiallyMasked(material: THREE.Material, worldPoint: THREE.Vector3): boolean {
  const state = material.userData[SPATIAL_PATCH_STATE_KEY] as SpatialPatchState | undefined;
  return !!state && isPointInsideSpatialMask(worldPoint.clone().applyMatrix4(state.config.worldToLocal), state.config);
}

/** Draw the existing city for one synchronous capture without changing any
 * saved masks, recompiling materials or allowing a tile update between views. */
export function withUnmaskedSpatialTiles<T>(tiles: THREE.Object3D | null | undefined, capture: () => T): T {
  const restored = new Set<THREE.Material>();
  const undo: (() => void)[] = [];
  tiles?.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      const uniforms = spatialUniforms.get(material);
      if (!uniforms || restored.has(material)) continue;
      restored.add(material);
      const siteCount = uniforms.siteMaskCount.value;
      const cleanupCount = uniforms.mapCleanupCount.value;
      uniforms.siteMaskCount.value = 0;
      uniforms.mapCleanupCount.value = 0;
      undo.push(() => {
        uniforms.siteMaskCount.value = siteCount;
        uniforms.mapCleanupCount.value = cleanupCount;
      });
    }
  });
  try { return capture(); } finally { for (const restore of undo) restore(); }
}

export function unpatchMaterialSpatialMask(material: THREE.Material): void {
  const state = material.userData[SPATIAL_PATCH_STATE_KEY] as SpatialPatchState | undefined;
  if (!state) return;
  const uniforms = spatialUniforms.get(material);
  if (uniforms) {
    uniforms.siteMaskCount.value = 0;
    uniforms.mapCleanupCount.value = 0;
  }
  material.onBeforeCompile = state.onBeforeCompile;
  material.customProgramCacheKey = state.customProgramCacheKey;
  delete material.userData[SPATIAL_PATCH_STATE_KEY];
  material.needsUpdate = true;
}
