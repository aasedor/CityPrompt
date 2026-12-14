const MAX_LEAF_TRIANGLES = 8;
const MIN_LEAF_TRIANGLES = MAX_LEAF_TRIANGLES / 2;
// Start one millimetre above the datum so coplanar authored ground does not block itself.
const RECEIVER_HEIGHT = 0.001;

export type ShadowVector = readonly [east: number, north: number, up: number];

interface ShadowBvh {
  bounds: Float32Array;
  indices: Uint32Array;
  first: Uint32Array;
  leafCounts: Uint8Array;
  maxDepth: number;
}

function buildBvh(positions: Float32Array, onProgress: (fraction: number) => void): ShadowBvh {
  const triangleCount = positions.length / 9;
  const triangleBounds = new Float32Array(6 * triangleCount);
  const indices = new Uint32Array(triangleCount);
  for (let i = 0; i < triangleCount; i++) {
    const vertex = 9 * i;
    const bound = 6 * i;
    indices[i] = i;
    for (let axis = 0; axis < 3; axis++) {
      const a = positions[vertex + axis];
      const b = positions[vertex + axis + 3];
      const c = positions[vertex + axis + 6];
      const lower = Math.min(a, b, c);
      const upper = Math.max(a, b, c);
      if (!Number.isFinite(lower) || !Number.isFinite(upper)) {
        throw new Error('The authored geometry contains non-finite coordinates.');
      }
      triangleBounds[bound + axis] = lower;
      triangleBounds[bound + axis + 3] = upper;
    }
    if ((i & 0x3fff) === 0) onProgress(0.2 * i / triangleCount);
  }

  // A split leaves at least MIN_LEAF_TRIANGLES in both children, which bounds storage.
  const capacity = Math.max(1, 2 * Math.floor(triangleCount / MIN_LEAF_TRIANGLES) - 1);
  const bounds = new Float32Array(6 * capacity);
  const first = new Uint32Array(capacity);
  const leafCounts = new Uint8Array(capacity);
  let nextNode = 1;
  let maxDepth = 0;
  let completedTriangles = 0;
  let reportedTriangles = 0;

  function buildNode(node: number, start: number, end: number, depth: number) {
    let minEast = Infinity;
    let minNorth = Infinity;
    let minUp = Infinity;
    let maxEast = -Infinity;
    let maxNorth = -Infinity;
    let maxUp = -Infinity;
    let minCenterEast = Infinity;
    let minCenterNorth = Infinity;
    let minCenterUp = Infinity;
    let maxCenterEast = -Infinity;
    let maxCenterNorth = -Infinity;
    let maxCenterUp = -Infinity;
    for (let i = start; i < end; i++) {
      const bound = 6 * indices[i];
      const east = triangleBounds[bound];
      const north = triangleBounds[bound + 1];
      const up = triangleBounds[bound + 2];
      const eastMax = triangleBounds[bound + 3];
      const northMax = triangleBounds[bound + 4];
      const upMax = triangleBounds[bound + 5];
      minEast = Math.min(minEast, east);
      minNorth = Math.min(minNorth, north);
      minUp = Math.min(minUp, up);
      maxEast = Math.max(maxEast, eastMax);
      maxNorth = Math.max(maxNorth, northMax);
      maxUp = Math.max(maxUp, upMax);
      // Use twice the center coordinate. The common scale cancels in the split.
      minCenterEast = Math.min(minCenterEast, east + eastMax);
      minCenterNorth = Math.min(minCenterNorth, north + northMax);
      minCenterUp = Math.min(minCenterUp, up + upMax);
      maxCenterEast = Math.max(maxCenterEast, east + eastMax);
      maxCenterNorth = Math.max(maxCenterNorth, north + northMax);
      maxCenterUp = Math.max(maxCenterUp, up + upMax);
    }
    const bound = 6 * node;
    bounds[bound] = minEast;
    bounds[bound + 1] = minNorth;
    bounds[bound + 2] = minUp;
    bounds[bound + 3] = maxEast;
    bounds[bound + 4] = maxNorth;
    bounds[bound + 5] = maxUp;

    const count = end - start;
    if (count <= MAX_LEAF_TRIANGLES) {
      first[node] = start;
      leafCounts[node] = count;
      maxDepth = Math.max(maxDepth, depth);
      completedTriangles += count;
      if (completedTriangles - reportedTriangles >= 16_384) {
        onProgress(0.2 + 0.8 * completedTriangles / triangleCount);
        reportedTriangles = completedTriangles;
      }
      return;
    }

    const eastSpan = maxCenterEast - minCenterEast;
    const northSpan = maxCenterNorth - minCenterNorth;
    const upSpan = maxCenterUp - minCenterUp;
    let axis = 0;
    let plane = (maxCenterEast + minCenterEast) / 2;
    if (northSpan > eastSpan && northSpan >= upSpan) {
      axis = 1;
      plane = (maxCenterNorth + minCenterNorth) / 2;
    } else if (upSpan > eastSpan) {
      axis = 2;
      plane = (maxCenterUp + minCenterUp) / 2;
    }
    let split = start;
    for (let i = start; i < end; i++) {
      const triangle = indices[i];
      const bound = 6 * triangle + axis;
      if (triangleBounds[bound] + triangleBounds[bound + 3] < plane) {
        indices[i] = indices[split];
        indices[split] = triangle;
        split++;
      }
    }
    // Keep the tree shallow when centers coincide or the spatial split is skewed.
    const minChild = Math.max(MIN_LEAF_TRIANGLES, Math.floor(count / 8));
    if (split - start < minChild || end - split < minChild) split = start + Math.floor(count / 2);

    const left = nextNode;
    nextNode += 2;
    first[node] = left;
    buildNode(left, start, split, depth + 1);
    buildNode(left + 1, split, end, depth + 1);
  }

  onProgress(0.2);
  buildNode(0, 0, triangleCount, 0);
  onProgress(1);
  return { bounds, indices, first, leafCounts, maxDepth };
}

function hitsBounds(
  bounds: Float32Array,
  offset: number,
  origin: readonly number[],
  inverse: ShadowVector,
): boolean {
  let near = 0;
  let far = Infinity;
  for (let axis = 0; axis < 3; axis++) {
    const min = bounds[offset + axis];
    const max = bounds[offset + axis + 3];
    if (!Number.isFinite(inverse[axis])) {
      if (origin[axis] < min || origin[axis] > max) return false;
      continue;
    }
    const a = (min - origin[axis]) * inverse[axis];
    const b = (max - origin[axis]) * inverse[axis];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return false;
  }
  return true;
}

function hitsTriangle(
  positions: Float32Array,
  offset: number,
  origin: readonly number[],
  direction: ShadowVector,
): boolean {
  // Möller–Trumbore intersection with either winding visible to the receiver.
  const ex = positions[offset + 3] - positions[offset];
  const ey = positions[offset + 4] - positions[offset + 1];
  const ez = positions[offset + 5] - positions[offset + 2];
  const fx = positions[offset + 6] - positions[offset];
  const fy = positions[offset + 7] - positions[offset + 1];
  const fz = positions[offset + 8] - positions[offset + 2];
  const px = direction[1] * fz - direction[2] * fy;
  const py = direction[2] * fx - direction[0] * fz;
  const pz = direction[0] * fy - direction[1] * fx;
  const determinant = ex * px + ey * py + ez * pz;
  if (Math.abs(determinant) < 1e-12) return false;

  const inverse = 1 / determinant;
  const tx = origin[0] - positions[offset];
  const ty = origin[1] - positions[offset + 1];
  const tz = origin[2] - positions[offset + 2];
  const u = (tx * px + ty * py + tz * pz) * inverse;
  const edgeTolerance = 1e-9;
  if (u < -edgeTolerance || u > 1 + edgeTolerance) return false;

  const qx = ty * ez - tz * ey;
  const qy = tz * ex - tx * ez;
  const qz = tx * ey - ty * ex;
  const v = (direction[0] * qx + direction[1] * qy + direction[2] * qz) * inverse;
  if (v < -edgeTolerance || u + v > 1 + edgeTolerance) return false;
  return (fx * qx + fy * qy + fz * qz) * inverse > 0;
}

/** An any-hit raycast for a batch of ground receivers and one immutable mesh snapshot. */
export function createShadowRaycaster(
  positions: Float32Array,
  onProgress: (fraction: number) => void,
): (east: number, north: number, direction: ShadowVector, inverse: ShadowVector, groundHeight?: number) => boolean {
  const { bounds, indices, first, leafCounts, maxDepth } = buildBvh(positions, onProgress);
  const stack = new Uint32Array(maxDepth + 1);
  const origin = [0, 0, RECEIVER_HEIGHT];
  return (east, north, direction, inverse, groundHeight = 0) => {
    origin[0] = east;
    origin[1] = north;
    origin[2] = groundHeight + RECEIVER_HEIGHT;
    let pending = 1;
    stack[0] = 0;
    while (pending > 0) {
      const node = stack[--pending];
      if (!hitsBounds(bounds, 6 * node, origin, inverse)) continue;
      const count = leafCounts[node];
      const start = first[node];
      if (count === 0) {
        stack[pending++] = start + 1;
        stack[pending++] = start;
      } else {
        const end = start + count;
        for (let i = start; i < end; i++) {
          if (hitsTriangle(positions, 9 * indices[i], origin, direction)) return true;
        }
      }
    }
    return false;
  };
}
