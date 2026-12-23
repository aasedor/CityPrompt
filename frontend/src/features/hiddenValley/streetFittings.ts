import * as T from 'three';
import type { Slab, StreetPack, XY } from './streetGeometry';

// C-102's GLB is centred on PDF point (1058, 884). Registration is a
// single rigid translation in metres for all 22 footprints on the sheet.
export const riseOrigin: XY = [-33.369656 - 884 / 5.67, -432.364156 + 1058 / 5.67];
export const toRise = ([x, z]: XY): XY => [x - riseOrigin[0], z - riseOrigin[1]];

// These supports share SG_13-432_8X105_H in the January 2025 inventory.
// Yellow is a visual inference from Gate, Park Place and Place median.
// The inventory describes the size, not a measured colour or post height.
const medianPosts = new Set([
  '1110506174', '1110506175', '1110506177', '1110506179',
  '1110506205', '1110506206', '1110506196', '1110506197',
  '1110506624', '1110506626', '1110181077', '1110181078',
]);

export function yellowDelineator(unit: Slab) {
  return unit.faces?.[0]?.[0] === 'flex' && (unit.yellowPost === true || medianPosts.has(unit.post ?? ''));
}

// The Circle source uses 14-307 for both median approaches and
// 14-308 on either roadside. Compass direction alone does not select
// the artwork. The Place corner uses the roadside plate as an estimate.
export function pedestrianPlate(unit: Slab) {
  return unit.post === '1110506694' || unit.post === '1110506731' ? 1 : 0;
}

export function riseGroups(pack: StreetPack) {
  return pack.cameras.find(s => s.k === 'rise' && s.sheet === 2)!.groups;
}

export function describePost(unit: Slab) {
  if (!unit.faces?.length) return 'Unconfirmed';
  const face = (type: string) => unit.faces!.filter(f => f[0] === type).length;
  if (face('flex')) return yellowDelineator(unit) ? 'Yellow flexible post' : 'White flexible post';
  if (face('marker')) return 'Striped marker';
  if (face('ped') && face('right') === 2) return 'Crossing and Keep Right on both sides';
  if (face('ped') === 2 && face('right')) return 'Crossing on both sides and Keep Right on one side';
  if (face('ped')) return 'Pedestrian crossing';
  return face('right') === 2 ? 'Keep Right on both sides' : 'Keep Right';
}

function markerTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8c542'; ctx.fillRect(0, 0, 128, 384);
  ctx.fillStyle = '#242423';
  for (let y = -80; y < 520; y += 124) {
    ctx.beginPath();
    ctx.moveTo(2, y); ctx.lineTo(126, y - 124);
    ctx.lineTo(126, y - 62); ctx.lineTo(2, y + 62); ctx.fill();
  }
  const texture = new T.CanvasTexture(c);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

// Both renderers use the same faces, mounting hardware and upright supports.
// The origin of an assembly sits on top of its slab. Heights are illustrative.
export function streetFittings(plates: string[], repaint: () => void) {
  const materials = new Set<T.Material>(), textures = new Set<T.Texture>();
  const faces = new Map<number, T.Texture>();
  const loader = new T.TextureLoader();
  let disposed = false;
  function texture(id: number) {
    const loaded = faces.get(id);
    if (loaded) return loaded;
    const map = id === -1 ? markerTexture() : loader.load(plates[id], () => { if (!disposed) repaint(); });
    map.colorSpace = T.SRGBColorSpace;
    if (id !== -1) map.flipY = false;
    map.anisotropy = 4;
    faces.set(id, map);
    textures.add(map);
    return map;
  }
  function mat(color: string, map?: T.Texture) {
    const material = new T.MeshLambertMaterial({ color, map: map ?? null });
    materials.add(material);
    return material;
  }
  const metal = mat('#a2a29c'), grey = mat('#c4beb0'), backing = mat('#d7e342');
  const sleeve = mat('#ffd33e'), white = mat('#f3f1e8'), dark = mat('#44484d');
  function build(unit: Slab) {
    const group = new T.Group();
    group.name = unit.post ?? unit.basis ?? 'Unmatched';
    const panels = unit.faces ?? [];
    const post = panels[0]?.[0] === 'flex';
    const high = post ? 1.20 : panels.some(f => f[0] === 'ped') ? 3.14 : panels[0]?.[0] === 'marker' ? 1.90 : 1.71;
    function add(g: T.BufferGeometry, m: T.Material, y: number, x = 0, z = 0) {
      const mesh = new T.Mesh(g,m);
      mesh.position.set(x,y - .15,z);
      mesh.castShadow = true;
      group.add(mesh);
      return mesh;
    }
    function pole(r: number, a: number, b: number, material: T.Material) {
      return add(new T.CylinderGeometry(r,r,b-a,16),material,(a+b)/2);
    }
    if (!panels.length) return { group, high:0 };
    if (post) {
      pole(.113,.15,.178,dark);
      add(new T.CylinderGeometry(.051,.105,.041,16),dark,.1985);
      pole(.04,.219,high,yellowDelineator(unit) ? sleeve : white);
      pole(.041,.88,.945,grey);
      pole(.041,1.058,1.12,grey);
    } else {
      add(new T.BoxGeometry(.23,.018,.23),metal,.159);
      for (const dx of [-.085,.085]) for (const dz of [-.085,.085]) {
        add(new T.CylinderGeometry(.012,.012,.018,6),dark,.177,dx,dz);
      }
      pole(.056,.168,.225,metal);
      pole(.032,.225,high,metal);
    }
    for (const [kind, angle] of panels) {
      if (angle === null) continue;
      const heading = angle * Math.PI / 180;
      const walk = kind === 'ped', stripe = kind === 'marker';
      const w = stripe ? .30 : .60, h = stripe ? .9 : .75;
      const y = walk ? 2.83 : stripe ? 1.51 : 1.39;
      function panel(offset: number, g: T.BufferGeometry, material: T.Material, dy = 0) {
        const mesh = add(g,material,y+dy,Math.sin(heading)*offset,-Math.cos(heading)*offset);
        mesh.rotation.y = Math.PI - heading;
        return mesh;
      }
      // The inventory lists both median backboards. The May 2025 side
      // view also shows the fluorescent edge at the Place corner.
      const board = walk && (unit.post === '1110506694' || unit.basis === 'photo');
      if (board) {
        panel(.046,new T.BoxGeometry(.75,.9,.006),backing);
        panel(.04,new T.BoxGeometry(.75,.9,.006),metal);
      }
      panel(.059,new T.BoxGeometry(w,h,.017),metal);
      const id = stripe ? -1 : walk ? pedestrianPlate(unit) : 2;
      const face = panel(.069,new T.PlaneGeometry(w-.009,h-.01),mat('#f8f7f2',texture(id)));
      face.name = kind + '-' + angle;
      face.castShadow = false;
      for (const dy of [-.23,.23]) panel(board ? .028 : .04,new T.BoxGeometry(w*.66,.032,.021),grey,dy);
    }
    return {group,high};
  }
  return { build, dispose() {
    disposed = true;
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  } };
}
