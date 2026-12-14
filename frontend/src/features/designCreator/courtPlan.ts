// X right, Z towards the street. All levels share the same unscaled datum.
// Wall, slab and balustrade follow concentric arcs, including the re-entrant corners.
export type CourtSize = { width: number; depth: number; storeys: number };
export type Point = { x: number; z: number };
type Corner = [number, number, number]; // signed radius is negative inside the court
export const arcSteps = 8;
export const courtMinimum = { width: 26, depth: 18, storeys: 3 };

export function courtLevel({ width, depth, storeys }: CourtSize, level: number) {
  const half = (width - 4.2) / 2;
  const rear = (depth - 4.2) / 2;
  const wing = half * 0.64;
  const opening = half - wing;
  const spine = 0.84 * rear;
  const join = spine - rear;
  const remaining = (storeys - 1 - level) / (storeys - 1);
  const arm = (ratio: number) => {
    const length = 1.16 * rear * ratio;
    return length >= 4.5 ? length : 0;
  };
  const left = arm(Math.min(1, 1.32 * remaining));
  const right = arm(Math.min(0.88, 1.26 * (remaining - 0.19)));
  const end = level === storeys - 1 ? half * 0.84 : half;
  const tip = (length: number) => Math.min(5.2, wing * 0.44, length - 2.2);
  const back = Math.min(3.6, wing * 0.38, spine * 0.4);
  const corners: Corner[] = [
    [-end, -rear, back],
    [end, -rear, back],
  ];
  if (right)
    corners.push(
      [half, join + right, tip(right)],
      [opening, join + right, tip(right)],
      [opening, join, -2.05],
    );
  else corners.push([end, join, back]);
  if (left)
    corners.push(
      [-opening, join, -2.05],
      [-opening, join + left, tip(left)],
      [-half, join + left, tip(left)],
    );
  else corners.push([-end, join, back]);
  return { corners, half, opening, spine, join, rear, wing, left, right, end };
}

export function courtRing({ corners }: ReturnType<typeof courtLevel>, offset = 0) {
  const points: Point[] = [];
  corners.forEach(([x, z, r], index) => {
    const [px, pz] = corners[(index + corners.length - 1) % corners.length];
    const sign = Math.sign(r);
    const angle = Math.atan2(z - pz, x - px) - (sign * Math.PI) / 2;
    const cx = x - Math.abs(r) * Math.cos(angle) + r * Math.sin(angle);
    const cz = z - Math.abs(r) * Math.sin(angle) - r * Math.cos(angle);
    for (let i = 0; i <= arcSteps; i++) {
      const a = angle + (sign * i * Math.PI) / (2 * arcSteps);
      points.push({
        x: cx + (Math.abs(r) + sign * offset) * Math.cos(a),
        z: cz + (Math.abs(r) + sign * offset) * Math.sin(a),
      });
    }
  });
  return points;
}

export function courtArea(d: CourtSize) {
  // Shoelace the actual, faceted enclosure, before adding outdoor galleries.
  let twice = 0;
  for (let level = 0; level < d.storeys; level++) {
    const ring = courtRing(courtLevel(d, level));
    ring.forEach(({ x, z }, i) => {
      const next = ring[(i + 1) % ring.length];
      twice += x * next.z - z * next.x;
    });
  }
  return Math.round(twice * 50) / 100;
}
