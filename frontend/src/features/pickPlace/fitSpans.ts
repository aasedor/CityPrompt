// Knots are in the retained GLB's local metres. Each pair bounds a run of
// infill. Gaps between pairs (doors, returns, etc.) move at their original
// size. Both outer edges move equally so the placement anchor stays fixed.
export type SpanMap = { from: number[]; to: number[] };

export function fitSpans(from: number[], delta: number): SpanMap {
  let flexible = 0;
  for (let i = 0; i < from.length; i += 2) flexible += from[i + 1] - from[i];
  let shift = -delta / 2;
  const to = from.map((x, i) => {
    if (i % 2) shift += (delta * (x - from[i - 1])) / flexible;
    return x + shift;
  });
  return { from, to };
}

export function mapPosition(x: number, { from, to }: SpanMap): number {
  if (x <= from[0]) return x + to[0] - from[0];
  for (let i = 1; i < from.length; i++) {
    if (x <= from[i]) {
      const t = (x - from[i - 1]) / (from[i] - from[i - 1]);
      return to[i - 1] + t * (to[i] - to[i - 1]);
    }
  }
  const last = from.length - 1;
  return x + to[last] - from[last];
}
