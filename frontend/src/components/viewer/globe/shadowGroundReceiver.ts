import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import type { PolicyGroundHeight } from '@/features/policyPlans/policyTerrain';
import type { ShadowGroundField } from '@/features/presentationStudy/shadowGroundField';
import { shadowGroundFrame, shadowStudyArea, type ShadowStudySite } from './shadowStudyGeometry';
import { normalizeTileMaskRing, pointInTileMaskRing } from './tileMaskGeometry';

const TARGET_SPACING_M = 10;
const MAX_INTERVALS = 256;

/** Resolve one local receiver from a prepared design plane and independent terrain. */
export function createShadowGroundField(
  site: ShadowStudySite,
  heightAt: PolicyGroundHeight,
  authoredBoundary?: readonly (readonly [number, number])[],
): ShadowGroundField | null {
  const { longitude, latitude, height, radius } = site;
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || !Number.isFinite(height)
    || Math.abs(longitude) > 180 || Math.abs(latitude) > 90 || !(radius > 0) || !Number.isFinite(radius)) return null;

  // Use an even number of intervals so the site origin is a vertex.
  const intervals = Math.min(MAX_INTERVALS, 2 * Math.ceil(radius / TARGET_SPACING_M));
  const spacing = 2 * radius / intervals;
  if (!Number.isFinite(spacing)) return null;
  const columns = intervals + 1;
  const rows = intervals + 1;
  const minEast = -radius;
  const minNorth = -radius;
  const heights = new Float32Array(columns * rows);
  const { groundToWorld, worldToGround } = shadowGroundFrame(site);
  // Cells crossing the prepared boundary interpolate between their surface vertices.
  const boundary = authoredBoundary && normalizeTileMaskRing(
    shadowStudyArea(site, authoredBoundary).map(([x, y]) => ({ x, y })),
  );
  if (authoredBoundary && !boundary) return null;

  const point = new THREE.Vector3();
  const local = { x: 0, y: 0 };
  const cartographic = { lat: 0, lon: 0, height: 0 };
  for (let row = 0; row < rows; row++) {
    local.y = minNorth + row * spacing;
    for (let column = 0; column < columns; column++) {
      local.x = minEast + column * spacing;
      if (boundary && pointInTileMaskRing(local, boundary)) continue;
      point.set(local.x, local.y, 0).applyMatrix4(groundToWorld);
      const { lat, lon } = WGS84_ELLIPSOID.getPositionToCartographic(point, cartographic);
      const elevation = heightAt(THREE.MathUtils.radToDeg(lon), THREE.MathUtils.radToDeg(lat));
      if (elevation === null || !Number.isFinite(elevation)) return null;
      WGS84_ELLIPSOID.getCartographicToPosition(lat, lon, elevation, point).applyMatrix4(worldToGround);
      const localHeight = Math.fround(point.z);
      if (!Number.isFinite(localHeight)) return null;
      heights[row * columns + column] = localHeight;
    }
  }
  return { minEast, minNorth, spacing, columns, rows, heights };
}

/** Triangulate the receiver with the southeast–northwest diagonal in every cell. */
export function createShadowGroundGeometry(field: ShadowGroundField): THREE.BufferGeometry {
  const { minEast, minNorth, spacing, columns, rows, heights } = field;
  const positions = new Float32Array(heights.length * 3);
  const indices: number[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const index = row * columns + column;
      positions[index * 3] = minEast + column * spacing;
      positions[index * 3 + 1] = minNorth + row * spacing;
      positions[index * 3 + 2] = heights[index];
      if (column < columns - 1 && row < rows - 1) {
        const southeast = index + 1;
        const northwest = index + columns;
        const northeast = northwest + 1;
        indices.push(index, southeast, northwest, southeast, northeast, northwest);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
