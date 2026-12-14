import { bayCount, buildingEnvelope, pierWidth, recessDepth, type DetailedBuilding } from './design';
import { masonry, pane, shadedPane, soffit } from './finishes';
import type { Parts } from './geometry';

const metal = '#334149',
  sill = '#ded7c8',
  reveal = '#786350',
  rail = '#cfcdc1';
type Member = (
  material: string,
  x: number,
  y: number,
  out: number,
  width: number,
  height: number,
  depth: number,
) => void;

function glazing(
  part: Member,
  x: number,
  base: number,
  width: number,
  height: number,
  offset: number,
  seed: number,
  door: boolean,
) {
  // Recess the frames into a real opening. Keep a separate, opaque glass layer so
  // the saved GLB works with the same depth and shadow settings as the preview.
  const mid = base + height / 2;
  part(metal, x, mid, offset - 0.2, width, height, 0.09);
  part(seed % 4 === 0 ? shadedPane : pane, x, mid, offset - 0.134, width - 0.13, height - 0.13, 0.044);
  part(metal, x, base + height * 0.72, offset - 0.096, width, 0.052, 0.052);
  const mullion = door ? 0 : width * (seed % 2 ? 0.18 : -0.18);
  part(metal, x + mullion, mid, offset - 0.096, 0.055, height, 0.052);
  if (door) {
    for (const sign of [-1, 1]) {
      part(metal, x + sign * width * 0.35, mid, offset - 0.097, 0.06, height, 0.05);
      part(sill, x + sign * 0.08, base + 1.13, offset - 0.055, 0.035, 0.61, 0.045);
    }
  } else if (seed % 3 === 1) {
    part('#bac3c2', x, base + height * 0.84, offset - 0.109, width - 0.14, height * 0.205, 0.012);
  }
}

function guard(part: Member, x: number, base: number, out: number, width: number, inset: boolean) {
  const finish = inset ? rail : metal;
  part(finish, x, base + 1.08, out, width, 0.065, 0.075);
  part(finish, x, base + 0.085, out, width, 0.045, 0.05);
  const count = Math.ceil(width / 0.145);
  for (let i = 0; i <= count; i++) {
    const post = i === 0 || i === count || i === Math.floor(count / 2);
    part(
      finish,
      x + (i / count - 0.5) * (width - 0.05),
      base + (post ? 0.54 : 0.58),
      out,
      post ? 0.047 : 0.022,
      post ? 1.08 : 0.99,
      0.04,
    );
  }
  if (!inset) {
    for (const sign of [-1, 1]) {
      const end = x + (sign * (width - 0.05)) / 2;
      part(metal, end, base + 1.08, out / 2, 0.06, 0.065, out);
      part('#879b9e', end, base + 0.53, out / 2, 0.034, 1.04, out);
    }
  }
}

function portal(part: Member, x: number, base: number, width: number, reach: number) {
  // Timber-lined portal and a projecting fascia with slim stays back to the head.
  for (const side of [-1, 1]) {
    part(soffit, x + side * (width / 2 + 0.085), base + 1.68, 0.07, 0.17, 3.36, 0.26);
    part(metal, x + side * width * 0.43, base + 3.42, reach / 2, 0.048, 0.17, reach);
    part('#fff0c3', x + side * (width / 2 + 0.085), base + 2.23, 0.207, 0.06, 0.49, 0.027);
  }
  part(soffit, x, base + 3.18, reach / 2, width + 0.42, 0.21, reach);
  part(metal, x, base + 3.31, reach / 2, width + 0.46, 0.06, reach + 0.04);
}

export function elevations(p: Parts, d: DetailedBuilding, wallTop: number, baseZ: number) {
  const { width, depth, inset } = buildingEnvelope(d);
  const isInset = d.balconyStyle === 'recessed';
  const skin = 0.22;
  for (let face = 0; face < 4; face++) {
    const angle = (face * Math.PI) / 2,
      c = Math.cos(angle),
      s = Math.sin(angle);
    const span = face % 2 ? depth - 2 * skin : width;
    const edge = (face % 2 ? width : depth) / 2;
    const bays = bayCount(span),
      pitch = span / bays;
    const entry = d.entry === 'left' ? 0 : d.entry === 'right' ? bays - 1 : Math.floor(bays / 2);
    const part: Member = (color, x, y, out, w, h, t) =>
      p.box(color, x * c + (edge + out) * s, y, baseZ - x * s + (edge + out) * c, w, h, t, angle);
    // The walls are assembled from piers and spandrels. No solid box behind windows.
    for (let floor = 0; floor < d.storeys; floor++) {
      const base = floor === 0 ? 0.16 : 4.2 + (floor - 1) * 3.2;
      const top = floor === d.storeys - 1 ? wallTop : 4.2 + floor * 3.2;
      const high = top - base;
      const shops = floor === 0 && d.use !== 'residential';
      for (let i = 0; i < bays; i++) {
        const x = (i + 0.5) * pitch - span / 2;
        const door = !face && !floor && i === entry;
        const balcony = face === 0 && floor > 0 && d.balconies && i % 3 === 1;
        const recessed = balcony && isInset;
        const recess = recessed ? recessDepth : 0;
        const opening = pitch - (door || shops || balcony ? pierWidth : 0.82);
        const sideWidth = (pitch - opening) / 2;
        const bottom = door || balcony ? 0 : shops ? 0.24 : floor === 0 ? 0.86 : 0.62;
        const head = floor === 0 ? 3.15 : 2.69;
        const mid = base + high / 2;
        for (const sign of [-1, 1]) {
          const jamb = x + (sign * (pitch - sideWidth)) / 2;
          part(masonry, jamb, mid, -skin / 2, sideWidth, high, skin);
          if (recessed) part(masonry, jamb, mid, -skin - recess / 2, sideWidth, high, recess);
        }
        if (bottom) {
          part(masonry, x, base + bottom / 2, -skin / 2, opening, bottom, skin);
          part(sill, x, base + bottom - 0.043, -0.056, opening + 0.06, 0.086, 0.32);
        }
        part(masonry, x, base + (head + high) / 2, -skin / 2, opening, high - head, skin);
        if (recessed) {
          part(soffit, x, base + head - 0.055, -recess / 2, opening, 0.11, recess);
          part(reveal, x, base + (head + high) / 2, -recess - skin / 2, opening, high - head, skin);
        }
        glazing(
          part,
          x,
          base + bottom,
          opening,
          head - bottom,
          -recess,
          face * 23 + floor * 3 + i,
          door || balcony,
        );
        if (door) portal(part, x, base, opening, inset - 0.055);
        if (balcony) {
          const deckWidth = opening - (recessed ? 0 : 0.04);
          part(sill, x, base - 0.088, recessed ? -0.71 : 0.71, deckWidth, 0.176, 1.58);
          const out = recessed ? -0.08 : 1.399;
          guard(part, x, base, out, deckWidth - 0.035, recessed);
          if ((i + floor) % 3 !== 0)
            p.planter(x - 0.23, base, baseZ + edge + out - 0.41, Math.min(1.48, opening - 0.78));
        }
      }
      if (floor === 0 && d.storeys > 1) part(sill, 0, top - 0.19, 0.038, span, 0.135, 0.105);
    }
  }
}

// The leading edge stops within the measured placement pad, even on the smallest plot.
export function timberEaves(p: Parts, d: DetailedBuilding, h: number, baseZ: number) {
  const { depth } = buildingEnvelope(d);
  p.box(soffit, 0, h - 0.25, baseZ + 0.26, d.width - 0.12, 0.3, depth + 0.91);
  p.box(metal, 0, h - 0.065, baseZ + 0.26, d.width - 0.04, 0.07, depth + 0.99);
}
