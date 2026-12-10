import terrain from './calgaryPolicyTerrain.json';

export type PolicyGroundHeight = (lng: number, lat: number) => number | null;

/** Bilinear interpolation of independent, bare-earth ellipsoidal heights.
 * The grid is row-major, starting in its southwest corner. */
export function makePolicyGround(
  values: Int16Array,
  { bounds, columns, rows }: Pick<typeof terrain, 'bounds' | 'columns' | 'rows'> = terrain,
): PolicyGroundHeight {
  if (values.length !== columns * rows) throw new Error('Invalid Calgary terrain grid.');
  const [west, south, east, north] = bounds;
  return (lng, lat) => {
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || lng < west || lng > east || lat < south || lat > north) return null;
    const x = (lng - west) * (columns - 1) / (east - west);
    const y = (lat - south) * (rows - 1) / (north - south);
    const col = Math.min(Math.floor(x), columns - 2);
    const row = Math.min(Math.floor(y), rows - 2);
    const at = row * columns + col, dx = x - col, dy = y - row;
    const lower = values[at] * (1 - dx) + values[at + 1] * dx;
    const upper = values[at + columns] * (1 - dx) + values[at + columns + 1] * dx;
    return (lower * (1 - dy) + upper * dy) / 10;
  };
}

let pending: Promise<PolicyGroundHeight> | undefined;

export function loadPolicyGround(): Promise<PolicyGroundHeight> {
  return pending ??= fetch(terrain.asset).then(async response => {
    if (!response.ok) throw new Error('Calgary ground elevations are unavailable.');
    return makePolicyGround(new Int16Array(await response.arrayBuffer()));
  }).catch(error => {
    pending = undefined;
    throw error;
  });
}
