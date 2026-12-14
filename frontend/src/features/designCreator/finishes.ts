import * as T from 'three';
import type { DetailedBuilding } from './design';

// Authored repeat tiles only. Never embed the student's reference image or metadata in the GLB.
export const masonry = '@wall';
export const soffit = '@soffit';
export const pane = '@pane';
export const shadedPane = '@shaded';
const tileSize = 256;

function variation(x: number, y: number) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n) - 0.5;
}

function swatch(base: string, kind: 'brick' | 'timber' | 'glass') {
  const data = new Uint8Array(tileSize * tileSize * 4);
  const colour = parseInt(base.slice(1), 16);
  const rgb = [colour >> 16, (colour >> 8) & 255, colour & 255];
  const joint = rgb[0] + rgb[1] + rgb[2] < 530 ? 206 : 126;
  for (let y = 0; y < tileSize; y++) {
    for (let x = 0; x < tileSize; x++) {
      const u = x / tileSize,
        v = y / tileSize;
      let tint = 0,
        mix = 0;
      if (kind === 'brick') {
        const row = Math.floor(v * 16);
        const unit = u * 8 + (row % 2) * 0.5;
        tint = 30 * variation(Math.floor(unit) % 8, row) + 12 * variation(x, y);
        // Running bond, 240 mm centres and 80 mm course, with recessed lime joints.
        if (y % 16 < 2 || unit % 1 < 0.04) mix = 0.64;
        if (y % 16 === 2) tint -= 22;
      } else if (kind === 'timber') {
        tint =
          23 * variation(Math.floor(u * 8), 2) +
          10 * variation(x, Math.floor(v * 8)) +
          5 * Math.sin(u * 160 + 1.5 * Math.sin(2 * Math.PI * v));
        if (x % 32 < 2) tint -= 54;
      } else {
        // A muted opaque reflection for predictable depth across preview, import and export.
        tint = (v - 0.5) * 47 + (v < 0.3 ? -12 : 0) + 3 * Math.sin(u * 19);
      }
      const idx = 4 * (y * tileSize + x);
      for (let k = 0; k < 3; k++)
        data[idx + k] = Math.min(255, Math.max(0, Math.round((1 - mix) * (rgb[k] + tint) + mix * joint)));
      data[idx + 3] = 255;
    }
  }
  const map = new T.DataTexture(data, tileSize, tileSize);
  map.colorSpace = T.SRGBColorSpace;
  if (kind !== 'glass') map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

export function finishFor(role: string, geometry: T.BufferGeometry, d: DetailedBuilding) {
  if (role === pane || role === shadedPane) {
    return new T.MeshStandardMaterial({
      name: 'Tinted glazing',
      roughness: 0.27,
      map: swatch(role === pane ? '#718c9c' : '#536e7e', 'glass'),
    });
  }
  const profile = role === soffit ? 'timber' : d.cladding;
  const colour = role === soffit ? '#bb7142' : d.colour;
  if (profile === 'smooth') return new T.MeshStandardMaterial({ color: colour, roughness: 0.82 });
  const { position, normal, uv } = geometry.attributes;
  // Metered coordinates keep bond and grain continuous through piers, lintels and jambs.
  for (let i = 0; i < position.count; i++) {
    const side = Math.abs(normal.getX(i)) > 0.65;
    const horizontal = Math.abs(normal.getY(i)) > 0.65;
    const x = side ? position.getZ(i) : position.getX(i);
    const y = horizontal ? position.getZ(i) : position.getY(i);
    if (role === soffit) uv.setXY(i, y / 1.12, x / 3.2);
    else if (profile === 'brick') uv.setXY(i, x / 1.92, y / 1.28);
    else uv.setXY(i, x / 1.12, y / 3.2);
  }
  return new T.MeshStandardMaterial({
    name: role === soffit ? 'Timber soffit' : profile + ' cladding',
    map: swatch(colour, profile),
    roughness: profile === 'brick' ? 0.91 : 0.69,
  });
}
