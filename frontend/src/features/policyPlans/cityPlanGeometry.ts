import * as THREE from "three";
import { WGS84_ELLIPSOID } from "3d-tiles-renderer";
import type { PlanTile } from "./citywidePlans";

export function cityPlanTileGeometry(
  tile: PlanTile,
  gridSize: number,
  height: number | ((lng: number, lat: number) => number),
  origin: THREE.Vector3,
  overview: boolean,
  subdivisions = 1,
) {
  const position: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const point = new THREE.Vector3();
  const size = gridSize * subdivisions;
  for (let row = 0; row <= size; row++)
    for (let col = 0; col <= size; col++) {
      // Interpolate the georeferenced print grid before sampling the finer DTM.
      const x = Math.min(Math.floor(col / subdivisions), gridSize - 1);
      const y = Math.min(Math.floor(row / subdivisions), gridSize - 1);
      const i = y * (gridSize + 1) + x;
      const dx = col / subdivisions - x, dy = row / subdivisions - y;
      const topLeft = tile.grid[i], topRight = tile.grid[i + 1];
      const bottomLeft = tile.grid[i + gridSize + 1], bottomRight = tile.grid[i + gridSize + 2];
      const interpolate = (axis: 0 | 1) => (topLeft[axis] * (1 - dx) + topRight[axis] * dx) * (1 - dy)
        + (bottomLeft[axis] * (1 - dx) + bottomRight[axis] * dx) * dy;
      const lon = interpolate(0), lat = interpolate(1);
      WGS84_ELLIPSOID.getCartographicToPosition(
        (lat * Math.PI) / 180,
        (lon * Math.PI) / 180,
        typeof height === "number" ? height : height(lon, lat),
        point,
      );
      position.push(...point.sub(origin).toArray());
      const u = col / size,
        v = row / size;
      uv.push(
        overview ? tile.rect[0] + u * (tile.rect[2] - tile.rect[0]) : u,
        1 - (overview ? tile.rect[1] + v * (tile.rect[3] - tile.rect[1]) : v),
      );
      if (row < size && col < size) {
        const a = row * (size + 1) + col,
          b = a + 1,
          c = a + size + 1,
          d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(position, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/** Match a map pixel, ignoring transparent paper and off-map margins. */
export function opaqueMapPixel(
  image: HTMLImageElement | ImageBitmap,
  uv: THREE.Vector2,
  context: CanvasRenderingContext2D,
): boolean {
  const width = 'naturalWidth' in image ? image.naturalWidth : image.width;
  const height = 'naturalHeight' in image ? image.naturalHeight : image.height;
  if (!width || !height) return false;
  const x = Math.max(
    0,
    Math.min(width - 1, Math.floor(uv.x * width)),
  );
  const y = Math.max(
    0,
    Math.min(
      height - 1,
      Math.floor((1 - uv.y) * height),
    ),
  );
  context.clearRect(0, 0, 1, 1);
  context.drawImage(image, x, y, 1, 1, 0, 0, 1, 1);
  return context.getImageData(0, 0, 1, 1).data[3] > 24;
}
