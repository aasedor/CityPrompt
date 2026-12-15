import { CylinderGeometry, Vector3 } from 'three';
import type { DetailedBuilding, TowerProfile } from './design';
import type { Parts } from './geometry';

// A tapered concrete shaft and a suspended occupied pod have independent vertical scales.
// The Calgary profile follows the elevation on https://www.calgarytower.com/architecture.
// The crown, mullion spacing and entrance pavilion are conceptual rather than surveyed.
export function observationTower(p: Parts, d: DetailedBuilding & { tower: TowerProfile }) {
  const { tower: t } = d;
  const calgary = d.reference === 'calgary-tower';
  const radius = t.pod / 2;
  const neck = t.neck / 2;
  const cone = (c: string, low: number, high: number, bottom: number, top = bottom, segments = 80) => {
    const g = new CylinderGeometry(top, bottom, high - low, segments);
    p.put(g, c, 0, (low + high) / 2, 0);
  };
  const beam = (c: string, a: Vector3, b: Vector3, r: number) => {
    const delta = b.clone().sub(a);
    const member = new CylinderGeometry(r, r, delta.length(), 6);
    member.rotateX(Math.PI / 2);
    member.lookAt(delta);
    const pos = a.lerp(b, 0.5);
    p.put(member, c, pos.x, pos.y, pos.z);
  };
  const point = (r: number, y: number, angle: number) =>
    new Vector3(r * Math.sin(angle), y, r * Math.cos(angle));
  const rhythm = (count: number, fn: (a: number, i: number) => void) => {
    for (let i = 0; i < count; i++) fn((i * 2 * Math.PI) / count, i);
  };
  const concrete = d.colour,
    metal = '#c7c9c6',
    graphite = '#38434a',
    white = '#eeede6';
  const skirt = t.deck - Math.min(4, t.deck * 0.1);
  const soffit = skirt - Math.min(t.pod * 0.13, t.deck * 0.1);
  const lip = t.deck + 3.2 * d.storeys * 0.56;
  const wall = lip - skirt;
  const cap = Math.min(radius * 0.47, (t.height - lip) * 0.57);
  const scale = Math.min(1, t.pod / 20);
  // Flush pad sets exact placement extents. Its surface, shaft and pod are separate solids.
  p.box('#bcb7ad', 0, 0.06, 0, d.width, 0.12, d.depth);
  const base = t.base / 2;
  // The Calgary shaft reaches 31 feet across at elevation 450 feet.
  const straight = calgary ? Math.min(137.16, soffit - 0.01) : Math.max(soffit * 0.65, soffit - 10);
  cone(concrete, 0.12, straight, base, neck);
  cone(concrete, straight, soffit, neck);
  const entryRadius = Math.min(base + 1.65 * scale, radius - 0.14);
  const entry = Math.min(4.4, soffit * 0.26);
  const door = entry * 0.67;
  const canopy = Math.min(6, radius * 0.85);
  const outer = Math.min(d.depth / 2 - 0.08, radius + 0.28);
  const front = Math.min(entryRadius + 0.09, outer - 0.2);
  const lightGlass = '#72919c';
  cone(graphite, 0.12, 0.27, entryRadius);
  cone(t.glass, 0.27, entry, entryRadius);
  cone(metal, door, door + 0.09, entryRadius + 0.055);
  rhythm(48, (a, i) => {
    const x = Math.sin(a),
      z = Math.cos(a);
    p.box(
      i % 4 === 0 ? white : metal,
      x * entryRadius,
      entry / 2 + 0.12,
      z * entryRadius,
      0.075,
      entry - 0.24,
      0.12,
      a,
    );
    // Lighter transom panes pick up the sky above the darker lobby.
    const step = (2 * Math.PI) / 48,
      paneR = entryRadius * Math.cos(step / 2) + 0.05;
    p.box(
      lightGlass,
      paneR * Math.sin(a + step / 2),
      (door + entry) / 2 + 0.04,
      paneR * Math.cos(a + step / 2),
      entryRadius * 2 * Math.sin(step / 2) - 0.09,
      entry - door - 0.09,
      0.025,
      a + step / 2,
    );
  });
  cone(metal, entry, entry + 0.28, entryRadius + 0.12);
  cone(white, entry + 0.28, entry + 0.4, entryRadius + 0.1);
  const lintel = entry * 0.81;
  const depth = outer - front + 0.5;
  p.box(metal, 0, lintel, outer - depth / 2, canopy, 0.19, depth);
  p.box(t.band, 0, lintel, outer - 0.025, canopy, 0.14, 0.055);
  for (const side of [-1, 1]) {
    p.box(white, side * canopy * 0.43, lintel / 2, outer - 0.12, 0.145, lintel, 0.145);
    const leaf = canopy * 0.215;
    p.box(lightGlass, side * leaf * 0.51, door / 2 + 0.06, front, leaf, door - 0.12, 0.09);
    p.box(metal, side * leaf, door / 2 + 0.06, front + 0.07, 0.095, door - 0.12, 0.13);
    p.box(white, side * 0.125, door * 0.43, front + 0.105, 0.045, door * 0.34, 0.045);
  }
  p.box(graphite, 0, door / 2 + 0.06, front + 0.05, 0.06, door - 0.12, 0.08);
  p.box(white, 0, door, front + 0.04, canopy * 0.54, 0.1, 0.16);
  // Splayed radial ribs under the pod, with daylight between the ribs and skirt.
  cone(graphite, soffit, skirt, neck, Math.max(neck, radius * 0.62));
  cone(metal, soffit - 0.24 * scale, soffit, neck * 1.07);
  rhythm(32, (a) => beam(metal, point(neck, soffit, a), point(radius * 0.73, skirt, a), 0.115 * scale));
  const rad = (fraction: number) => radius * (0.735 + 0.152 * fraction);
  const y = (fraction: number) => skirt + wall * fraction;
  const band = (c: string, lo: number, hi: number) => cone(c, y(lo), y(hi), rad(lo), rad(hi));
  band(t.band, 0, 0.43);
  band(t.glass, 0.43, 0.61);
  band(metal, 0.61, 0.81);
  band(t.glass, 0.81, 0.965);
  band(graphite, 0.965, 1);
  rhythm(64, (a) => {
    beam(graphite, point(rad(0), skirt, a), point(rad(1), lip, a), 0.043 * scale);
  });
  for (const f of [0, 0.43, 0.61, 0.81, 0.965])
    cone(graphite, y(f), y(f) + 0.07 * scale, rad(f) + 0.07 * scale);
  if (calgary) {
    // Glass floor installed in 2005. Approximate the 36 × 4.5 ft arc as ten bays.
    // https://www.calgarytower.com/tower-history
    const floor = y(0.81),
      outerR = rad(0.81) + 1.37,
      arc = 10.97 / outerR;
    const bays = 10;
    for (let i = 0; i < bays; i++) {
      const a = arc * ((i + 0.5) / bays - 0.5),
        x = Math.sin(a),
        z = Math.cos(a);
      const width = (outerR * arc) / bays;
      p.box(lightGlass, x * (outerR - 0.705), floor, z * (outerR - 0.705), width, 0.105, 1.41, a);
      p.box(lightGlass, x * outerR, (floor + lip) / 2, z * outerR, width - 0.01, lip - floor, 0.065, a);
      for (const h of [floor, lip - 0.12]) p.box(metal, x * outerR, h, z * outerR, width, 0.13, 0.14, a);
    }
    for (let i = 0; i <= bays; i++) {
      const a = arc * (i / bays - 0.5);
      beam(graphite, point(outerR, floor, a), point(outerR, lip, a), 0.056);
      beam(metal, point(rad(0.78), y(0.78), a), point(outerR, floor, a), 0.06);
      if (i === 0 || i === bays)
        p.box(
          t.glass,
          Math.sin(a) * (outerR - 0.68),
          (floor + lip) / 2,
          Math.cos(a) * (outerR - 0.68),
          0.06,
          lip - floor,
          1.36,
          a,
        );
    }
  }
  // Recessed fascia, projecting rim, clerestory and shallow segmented dome.
  cone(white, lip, lip + cap * 0.07, radius * 0.951, radius);
  cone(graphite, lip + cap * 0.07, lip + cap * 0.1, radius);
  cone(metal, lip + cap * 0.1, lip + cap * 0.145, radius);
  const roofY = (u: number) => lip + cap * (0.145 + 0.53 * (1 - (1 - u) ** 2));
  const roofR = (u: number) => radius * (0.89 - 0.615 * u);
  for (let i = 0; i < 10; i++) {
    const u = i / 10,
      v = (i + 1) / 10;
    cone(i === 0 ? t.glass : metal, roofY(u), roofY(v), roofR(u), roofR(v));
  }
  rhythm(40, (a, i) => {
    beam(white, point(roofR(0), roofY(0), a), point(roofR(0.1), roofY(0.1), a), 0.055 * scale);
    if (i % 2 === 0) {
      const r = roofR(0.55);
      p.put(
        new CylinderGeometry(0.046 * radius, 0.048 * radius, 0.17 * scale, 16).rotateX(0.36),
        graphite,
        r * Math.sin(a),
        roofY(0.55),
        r * Math.cos(a),
        a,
      );
    }
  });
  const crown = lip + cap;
  cone(white, roofY(1), crown, radius * 0.275, radius * 0.35);
  rhythm(36, (a) =>
    beam(metal, point(radius * 0.275, roofY(1), a), point(radius * 0.35, crown, a), 0.05 * scale),
  );
  cone(graphite, crown, crown + cap * 0.04, radius * 0.35, radius * 0.08);
  const top = crown + cap * 0.04,
    mast = t.height - top;
  cone(graphite, top, top + mast * 0.22, 0.44 * scale, 0.32 * scale, 16);
  cone(t.band, top + mast * 0.22, top + mast * 0.53, 0.32 * scale, 0.19 * scale, 16);
  cone(white, top + mast * 0.53, t.height, 0.19 * scale, 0.08 * scale, 12);
  cone(t.band, top + mast * 0.11, top + mast * 0.145, 1.65 * scale);
  cone(metal, top + mast * 0.145, top + mast * 0.162, 1.65 * scale, 1.12 * scale);
}
