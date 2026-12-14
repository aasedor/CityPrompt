import * as T from 'three';

// Each compressed layer contains shared, existing-only or proposal-only geometry.
// Fetch only when Isometric opens. Never put a partial scene on the page.
const urls = import.meta.glob<string>('./media/district/*.mesh', {
  eager: true,
  import: 'default',
  query: '?url',
});
const layers = [
  'land',
  'city',
  'civic',
  'trees',
  'existing',
  'east',
  'fort',
  'homes',
  'park',
  'rail',
  'towers',
];
let files: Promise<ArrayBuffer[]> | undefined;
export function districtFiles() {
  return (files ??= Promise.all(
    layers.map(async (name) => {
      const url = urls['./media/district/' + name + '.mesh'];
      if (!url) throw Error('District layer is missing');
      const r = await fetch(url);
      if (!r.ok || !r.body) throw Error('District download failed');
      const data = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      if (new DataView(data).getUint32(0) !== 0x43503344) throw Error('Invalid district layer');
      return data;
    }),
  ).catch((e) => {
    files = undefined;
    throw e;
  }));
}

type Add = (mesh: T.Mesh, phase: number, style: number) => void;
export function unpack(buffer: ArrayBuffer, material: T.Material, add: Add) {
  const input = new DataView(buffer),
    bytes = new Uint8Array(buffer);
  let at = 8;
  // Little-endian deltas stored as separate byte planes for compression.
  const read = (n: number, size: number) => {
    const out = size === 2 ? new Int16Array(n) : new Uint32Array(n);
    let value = 0;
    for (let i = 0; i < n; i++) {
      value += bytes[at + i] + (bytes[at + n + i] << 8);
      if (size === 4) value += (bytes[at + 2 * n + i] << 16) + (bytes[at + 3 * n + i] << 24);
      out[i] = value;
    }
    at += n * size;
    return out;
  };
  for (let left = input.getUint32(4, true); left > 0; left--) {
    const n = input.getUint32(at, true),
      count = input.getUint32(at + 4, true),
      phase = input.getUint32(at + 8, true),
      code = input.getUint32(at + 12, true);
    at += 16;
    if (
      phase > 2 ||
      code > 2 ||
      n > 2000000 ||
      count > 6000000 ||
      at + (code === 1 ? 8 * n : 14 * n + 4 * count) > buffer.byteLength
    )
      throw Error('Invalid district geometry');
    if (code === 1) {
      const tree = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), material, n);
      const tmp = new T.Matrix4();
      for (let i = 0; i < n; i++, at += 8) {
        const h = input.getInt16(at + 6, true) / 100;
        tmp.makeScale(h * 0.395, h * 0.36, h * 0.46);
        tmp.setPosition(
          input.getInt16(at, true) / 20,
          input.getInt16(at + 2, true) / 20,
          input.getInt16(at + 4, true) / 100 + h * 0.57,
        );
        tree.setMatrixAt(i, tmp);
        const k = ((i * 277) % 397) / 397;
        tree.setColorAt(i, new T.Color(0.43 + 0.3 * k, 0.58 + 0.2 * k, 0.29 + 0.12 * k));
      }
      add(tree, phase, 0);
      continue;
    }
    const geom = new T.BufferGeometry();
    const pos = new Float32Array(n * 3),
      rgb = new Uint8Array(n * 3),
      uv = new Float32Array(n * 3);
    for (let k = 0; k < 3; k++) {
      const v = read(n, 2);
      for (let i = 0; i < n; i++) pos[i * 3 + k] = v[i] / (k === 2 ? 100 : code === 2 ? 5 : 20);
    }
    const style = bytes[at + 3 * n] >> 4;
    if (style > 2) throw Error('Invalid district surface');
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) rgb[i * 3 + k] = bytes[at + n * k + i];
      const flags = bytes[at + 3 * n + i];
      if (flags >> 4 !== style) throw Error('Mixed surface types');
      uv[i * 3 + 2] = flags & 15;
    }
    at += 4 * n;
    for (let k = 0; k < 2; k++) {
      const v = read(n, 2);
      for (let i = 0; i < n; i++) uv[i * 3 + k] = v[i] / 128;
    }
    geom.setAttribute('position', new T.BufferAttribute(pos, 3));
    geom.setAttribute('color', new T.BufferAttribute(rgb, 3, true));
    if (style === 1) geom.setAttribute('surface', new T.BufferAttribute(uv, 3));
    geom.setIndex(new T.BufferAttribute(read(count, 4), 1));
    add(new T.Mesh(geom, material), phase, style);
  }
  if (at !== buffer.byteLength) throw Error('Unexpected district data');
}
