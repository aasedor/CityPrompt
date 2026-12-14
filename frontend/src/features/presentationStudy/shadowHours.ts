import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { calgaryStudyInstant, solarPosition } from './solarPosition';
import { createShadowRaycaster, type ShadowVector } from './shadowHoursBvh';
import { shadowGroundElevation, type ShadowGroundField } from './shadowGroundField';

type GroundPoint = readonly [east: number, north: number];

export interface ShadowHoursInput {
  /** Unindexed, nine floats per triangle in metres east, north and up from the site datum. */
  triangles: Float32Array;
  area: readonly GroundPoint[];
  date: string;
  latitude: number;
  longitude: number;
  /** Whole local minutes on the study date. The end may be 1440 for midnight. */
  start: number;
  end: number;
  cellSize?: number;
  ground?: ShadowGroundField;
  groundSource?: string;
}

export interface ShadowHoursResult {
  /** The southwest edge of the grid. Receivers are at cell centers, with north increasing by row. */
  minEast: number;
  minNorth: number;
  columns: number;
  rows: number;
  cellSize: number;
  /** Row-major minutes of shade during daylight. NaN marks centers outside the area. */
  shadowMinutes: Float32Array;
  daylightMinutes: number;
  windowMinutes: number;
  sampleCount: number;
  calculationMs: number;
  groundSource?: string;
}

export const SHADOW_HOURS_STEP_MINUTES = 5;

const MAX_GRID_CELLS = 120_000;
const RADIANS_PER_DEGREE = Math.PI / 180;

function cross(a: GroundPoint, b: GroundPoint, c: GroundPoint) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function segmentsIntersect(a: GroundPoint, b: GroundPoint, c: GroundPoint, d: GroundPoint) {
  for (let axis = 0; axis < 2; axis++) {
    if (Math.max(a[axis], b[axis]) < Math.min(c[axis], d[axis])
      || Math.max(c[axis], d[axis]) < Math.min(a[axis], b[axis])) return false;
  }
  return Math.sign(cross(a, b, c)) * Math.sign(cross(a, b, d)) <= 0
    && Math.sign(cross(c, d, a)) * Math.sign(cross(c, d, b)) <= 0;
}

function polygonRing(area: readonly GroundPoint[]): [number, number][] {
  const ring: [number, number][] = [];
  for (const [east, north] of area) {
    if (!Number.isFinite(east) || !Number.isFinite(north)) {
      throw new Error('The study area polygon contains non-finite coordinates.');
    }
    const previous = ring[ring.length - 1];
    if (!previous || east !== previous[0] || north !== previous[1]) ring.push([east, north]);
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (ring.length > 1 && first[0] === last[0] && first[1] === last[1]) ring.pop();
  if (ring.length < 3) throw new Error('Draw a study area polygon with at least three distinct points.');

  let doubleArea = 0;
  for (let i = 0; i < ring.length; i++) {
    const next = ring[(i + 1) % ring.length];
    doubleArea += cross(first, ring[i], next);
    for (let j = i + 2; j < ring.length; j++) {
      if (i === 0 && j === ring.length - 1) continue;
      if (segmentsIntersect(ring[i], next, ring[j], ring[(j + 1) % ring.length])) {
        throw new Error('The study area polygon must have a single boundary without crossings.');
      }
    }
  }
  if (!Number.isFinite(doubleArea) || doubleArea === 0) {
    throw new Error('The study area polygon must enclose a finite ground area.');
  }
  ring.push(first);
  return ring;
}

function createGrid(
  area: readonly GroundPoint[],
  requestedCellSize: number,
  onProgress: (fraction: number) => void,
  ground?: ShadowGroundField,
) {
  const ring = polygonRing(area);
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const point of ring) {
    west = Math.min(west, point[0]);
    south = Math.min(south, point[1]);
    east = Math.max(east, point[0]);
    north = Math.max(north, point[1]);
  }
  const width = east - west;
  const height = north - south;
  const cellCount = (length: number, size: number) => Math.max(1, Math.ceil(length / size));
  let cellSize = requestedCellSize;
  if (cellCount(width, cellSize) * cellCount(height, cellSize) > MAX_GRID_CELLS) {
    let lo = cellSize;
    let hi = Math.max(width, height);
    // Search for the smallest spacing within the cell budget, including narrow areas.
    for (let i = 0; i < 32; i++) {
      const mid = lo + (hi - lo) / 2;
      if (cellCount(width, mid) * cellCount(height, mid) > MAX_GRID_CELLS) lo = mid;
      else hi = mid;
    }
    cellSize = hi;
  }
  const columns = cellCount(width, cellSize);
  const rows = cellCount(height, cellSize);
  // Center the grid over the bounds so even a strip narrower than one cell can be sampled.
  const minEast = west - (columns * cellSize - width) / 2;
  const minNorth = south - (rows * cellSize - height) / 2;
  const shadowMinutes = new Float32Array(rows * columns).fill(NaN);
  const receiverHeights = ground ? new Float32Array(rows * columns) : null;
  const polygon = { type: 'Polygon' as const, coordinates: [ring] };
  const point = [0, 0];
  let inside = 0;
  for (let row = 0; row < rows; row++) {
    point[1] = minNorth + (row + 0.5) * cellSize;
    for (let column = 0; column < columns; column++) {
      point[0] = minEast + (column + 0.5) * cellSize;
      if (booleanPointInPolygon(point, polygon)) {
        const elevation = ground ? shadowGroundElevation(ground, point[0], point[1]) : 0;
        if (elevation === null) continue;
        const index = row * columns + column;
        shadowMinutes[index] = 0;
        if (receiverHeights) receiverHeights[index] = elevation;
        inside++;
      }
    }
    if (row % 32 === 0) onProgress(0.1 * (row + 1) / rows);
  }
  if (inside === 0) throw new Error('The study area polygon does not contain a sample point at the grid spacing.');
  onProgress(0.1);
  return { minEast, minNorth, columns, rows, cellSize, shadowMinutes, receiverHeights };
}

export function calculateShadowHours(
  input: ShadowHoursInput,
  onProgress: (fraction: number) => void = () => {},
): ShadowHoursResult {
  const started = performance.now();
  const { area, triangles, date, latitude, longitude, start, end, cellSize: requestedCellSize = 1 } = input;
  onProgress(0);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 1440 || end <= start) {
    throw new Error('Choose an increasing study interval within the same Alberta date.');
  }
  const utcDate = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(utcDate.getTime()) || utcDate.toISOString().slice(0, 10) !== date) {
    throw new Error('Choose a valid study date.');
  }
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90
    || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    throw new Error('The study site has invalid latitude or longitude.');
  }
  if (!Number.isFinite(requestedCellSize) || requestedCellSize <= 0) {
    throw new Error('The study cell size must be a positive distance in metres.');
  }
  if (triangles.length % 9 !== 0) throw new Error('The authored geometry must contain complete triangles.');

  const { receiverHeights, ...grid } = createGrid(area, requestedCellSize, onProgress, input.ground);
  const { rows, columns, minEast, minNorth, cellSize, shadowMinutes } = grid;
  const daylight: { direction: ShadowVector; inverse: ShadowVector; minutes: number }[] = [];
  let daylightMinutes = 0;
  let sampleCount = 0;
  for (let intervalStart = start; intervalStart < end; intervalStart += SHADOW_HOURS_STEP_MINUTES) {
    sampleCount++;
    const minutes = Math.min(SHADOW_HOURS_STEP_MINUTES, end - intervalStart);
    const midpoint = intervalStart + minutes / 2;
    const sun = solarPosition(calgaryStudyInstant({ date, hour: midpoint / 60 }), latitude, longitude);
    if (sun.elevation <= 0) continue;
    const azimuth = sun.azimuth * RADIANS_PER_DEGREE;
    const elevation = sun.elevation * RADIANS_PER_DEGREE;
    const horizontal = Math.cos(elevation);
    const direction: ShadowVector = [
      Math.sin(azimuth) * horizontal, Math.cos(azimuth) * horizontal, Math.sin(elevation),
    ];
    const inverse: ShadowVector = [1 / direction[0], 1 / direction[1], 1 / direction[2]];
    daylightMinutes += minutes;
    daylight.push({ direction, inverse, minutes });
  }

  if (triangles.length > 0 && daylight.length > 0) {
    const blocksSun = createShadowRaycaster(triangles, (fraction) => onProgress(0.1 + 0.25 * fraction));
    const rayRows = rows * daylight.length;
    for (const [sample, { direction, inverse, minutes }] of daylight.entries()) {
      for (let row = 0; row < rows; row++) {
        const north = minNorth + (row + 0.5) * cellSize;
        for (let column = 0; column < columns; column++) {
          const index = row * columns + column;
          const east = minEast + (column + 0.5) * cellSize;
          if (shadowMinutes[index] >= 0 && blocksSun(east, north, direction, inverse, receiverHeights?.[index])) {
            shadowMinutes[index] += minutes;
          }
        }
        const completedRows = sample * rows + row + 1;
        if (completedRows % 8 === 0 && completedRows < rayRows) {
          onProgress(0.35 + 0.65 * completedRows / rayRows);
        }
      }
    }
  }
  onProgress(1);
  return { ...grid, daylightMinutes, windowMinutes: end - start, sampleCount,
    calculationMs: performance.now() - started, groundSource: input.groundSource ?? 'design-datum' };
}
