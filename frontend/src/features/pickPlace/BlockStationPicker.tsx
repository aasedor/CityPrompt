import { useMemo } from 'react';

// Render the authored route in local metres. Project the pointer onto its
// nearest segment to get the same distance fraction used by the street mesh.
export function BlockStationPicker({
  route,
  value,
  onPick,
}: {
  route: number[][];
  value: number;
  onPick: (n: number) => void;
}) {
  const plan = useMemo(() => {
    if (route.length < 2) return null;
    const lon = route[0][0],
      lat = route[0][1],
      sx = 111320 * Math.cos((lat * Math.PI) / 180);
    const pts = route.map((p) => ({ x: (p[0] - lon) * sx, y: -(p[1] - lat) * 111320 }));
    const xs = pts.map((p) => p.x),
      ys = pts.map((p) => p.y);
    const left = Math.min(...xs),
      top = Math.min(...ys);
    const width = Math.max(1, Math.max(...xs) - left),
      height = Math.max(1, Math.max(...ys) - top);
    const pad = Math.max(width, height) * 0.08;
    const lengths = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
    const total = lengths.reduce((a, b) => a + b, 0);
    return total > 0
      ? {
          pts,
          lengths,
          total,
          view: [left - pad, top - pad, width + 2 * pad, height + 2 * pad].join(' '),
          pad,
        }
      : null;
  }, [route]);
  if (!plan) return null;
  const { pts, lengths, total } = plan;
  let remaining = (total * value) / 100,
    marker = pts[0];
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i] && lengths[i] > 0) {
      const t = remaining / lengths[i];
      marker = { x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, y: pts[i].y + (pts[i + 1].y - pts[i].y) * t };
      break;
    }
    remaining -= lengths[i];
  }
  return (
    <figure className="mt-2 rounded-lg border bg-slate-50 p-2">
      <svg
        aria-label="Block station plan"
        className="h-32 w-full cursor-crosshair"
        viewBox={plan.view}
        onClick={(event) => {
          const svg = event.currentTarget,
            matrix = svg.getScreenCTM();
          if (!matrix) return;
          const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
          let best = Infinity,
            along = 0,
            distance = 0;
          lengths.forEach((len, i) => {
            if (!len) return;
            const a = pts[i],
              b = pts[i + 1],
              t = Math.max(
                0,
                Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (len * len)),
              );
            const gap = Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
            if (gap < best) {
              best = gap;
              along = distance + t * len;
            }
            distance += len;
          });
          onPick(Math.max(1, Math.min(99, Math.round((100 * along) / total))));
        }}
      >
        <polyline
          fill="none"
          stroke="#475569"
          strokeWidth="5"
          vectorEffect="non-scaling-stroke"
          points={pts.map((p) => p.x + ',' + p.y).join(' ')}
        />
        <circle cx={marker.x} cy={marker.y} r={plan.pad * 0.45} fill="#318158" />
      </svg>
      <figcaption className="text-xs">
        Choose a point on the route · {Math.round((total * value) / 100)} m from start
      </figcaption>
    </figure>
  );
}
