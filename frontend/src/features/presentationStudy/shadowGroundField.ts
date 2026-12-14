/** Row-major terrain vertices in site-local metres, from the southwest corner. */
export interface ShadowGroundField {
  minEast: number;
  minNorth: number;
  spacing: number;
  columns: number;
  rows: number;
  heights: Float32Array;
}

/** Sample the same two planar faces per cell used by the visible receiver. */
export function shadowGroundElevation(field: ShadowGroundField, east: number, north: number): number | null {
  const { minEast, minNorth, spacing, columns, rows, heights } = field;
  if (columns < 2 || rows < 2 || !(spacing > 0) || !Number.isFinite(spacing)) return null;
  const maxColumn = columns - 1;
  const maxRow = rows - 1;
  const maxEast = minEast + maxColumn * spacing;
  const maxNorth = minNorth + maxRow * spacing;
  if (!(east >= minEast && east <= maxEast && north >= minNorth && north <= maxNorth)) return null;

  const x = Math.min(maxColumn, (east - minEast) / spacing);
  const y = Math.min(maxRow, (north - minNorth) / spacing);
  const column = Math.min(Math.floor(x), maxColumn - 1);
  const row = Math.min(Math.floor(y), maxRow - 1);
  const dx = x - column;
  const dy = y - row;
  const sw = row * columns + column;
  const se = sw + 1;
  const nw = sw + columns;
  const ne = nw + 1;

  const height = dx + dy <= 1
    ? (1 - dx - dy) * heights[sw] + dx * heights[se] + dy * heights[nw]
    : (1 - dy) * heights[se] + (dx + dy - 1) * heights[ne] + (1 - dx) * heights[nw];
  return Number.isFinite(height) ? height : null;
}
