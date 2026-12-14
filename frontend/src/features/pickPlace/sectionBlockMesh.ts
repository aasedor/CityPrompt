import { PUBLIC_REALM_STREET_ROAD_SURFACE_LIFT_METERS } from '@/components/viewer/globe/publicRealmDepthPolicy';
import {blockPoints,furnishingLayout} from './furnishingLayout';
import { sectionDetails, detailCentre } from './sectionDetailCatalogue';
import * as THREE from 'three';
import {
  stationNormals,
  streetStationElevationAt,
  type LocalPt,
  type StreetStationElevationInput,
} from '@/components/viewer/globe/streetMesh3D';
import {
  fixtureOffset,
  fixtureSizes,
  bandColor, finishes, isPaver, type Finish,
  type CustomSection,
  type Fixture,
  type SectionBand,
} from './customStreetSection';

export const sectionModels: Record<Fixture, string> = {
  bench: '/park-kits/calgary-details-v1/bus-bench.glb',
  shelter: '/park-kits/calgary-details-v1/heated-bus-shelter.glb',
  aspen: '/park-kits/prairie-foliage-v1/trembling-aspen.glb',
  grass: '/park-kits/prairie-foliage-v1/blue-grama.glb',
  bearberry: '/park-kits/prairie-foliage-v1/bearberry.glb',
};
export function bandsAt(s: CustomSection, percent: number) {
  const stations = [{ at: 0, bands: s.bands }, ...(s.stations ?? [])];
  const next = stations.findIndex((p) => p.at > percent);
  if (next < 0) return stations[stations.length - 1].bands;
  const a = stations[next - 1],
    b = stations[next];
  if (a.bands.length !== b.bands.length) return a.bands;
  const t = (percent - a.at) / (b.at - a.at);
  return a.bands.map((band, i) => ({ ...band, width: band.width + (b.bands[i].width - band.width) * t }));
}
export function surfaceHeight(b: SectionBand) {
  return b.raised ? 0.15 : 0;
}
const templates = new Map<Fixture, Promise<THREE.Group>>();
async function fallbackFixture(type: Fixture) {
  const g = new THREE.Group(),
    d = fixtureSizes[type];
  if (type === 'bench' || type === 'shelter') {
    function box(l: number, w: number, h: number, x: number, y: number, z: number, color: string) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(l, w, h), new THREE.MeshStandardMaterial({ color }));
      m.position.set(x, y, z);
      g.add(m);
    }
    if (type === 'bench') {
      box(d.length, d.width, 0.09, 0, 0, 0.445, '#986e4a');
      box(d.length, 0.07, 0.37, 0, d.width / 2 - 0.035, 0.665, '#986e4a');
      for (const x of [-0.65, 0.65]) box(0.09, 0.47, 0.4, x, 0, 0.2, '#414a4a');
    } else {
      box(d.length, d.width, 0.12, 0, 0, d.height - 0.06, '#35525d');
      for (const x of [-1.65, 1.65])
        for (const y of [-0.6, 0.6]) box(0.07, 0.07, 2.38, x, y, 1.19, '#526266');
      box(3.3, 0.05, 0.9, 0, 0.61, 1.13, '#99bdc1');
    }
  } else {
    const asset = type === 'aspen' ? 'aspen-young' : type === 'grass' ? 'blue-grama' : 'bearberry';
    const texture = await new THREE.TextureLoader().loadAsync('/street-section-art/' + asset + '.webp');
    texture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.35, side: THREE.DoubleSide });
    for (const angle of [0, Math.PI / 2]) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(type === 'aspen' ? 2 : d.width, d.height), mat);
      plane.rotation.set(Math.PI / 2, 0, angle, 'ZXY');
      plane.position.z = d.height / 2;
      g.add(plane);
    }
  }
  return g;
}
async function model(type: Fixture) {
  let cached = templates.get(type);
  if (!cached) {
    cached = import('three/examples/jsm/loaders/GLTFLoader.js')
      .then(async ({ GLTFLoader }) => {
        const gltf = await new GLTFLoader().loadAsync(sectionModels[type]);
        const root = gltf.scene;
        const box = new THREE.Box3().setFromObject(root),
          size = box.getSize(new THREE.Vector3()),
          center = box.getCenter(new THREE.Vector3());
        const oriented = new THREE.Group();
        oriented.add(root);
        root.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
        if ((type === 'bench' || type === 'shelter') && size.z > size.x) {
          oriented.rotation.y = Math.PI / 2;
          [size.x, size.z] = [size.z, size.x];
        }
        const fit = new THREE.Group();
        fit.add(oriented);
        const dims = fixtureSizes[type];
        fit.scale.set(
          (type === 'aspen' ? 2 : dims.length) / Math.max(size.x, 0.001),
          dims.height / Math.max(size.y, 0.001),
          (type === 'aspen' ? 2 : dims.width) / Math.max(size.z, 0.001),
        );
        // Convert glTF's Y-up coordinates to the globe's east/north/up frame.
        const enu = new THREE.Group();
        enu.add(fit);
        enu.rotation.x = Math.PI / 2;
        return enu;
      })
      .catch(() => fallbackFixture(type))
      .catch((e) => {
        templates.delete(type);
        throw e;
      });
    templates.set(type, cached);
  }
  return cached;
}
// One running-bond tile covers 200 × 200 mm (two staggered 100 mm courses).
function paverTexture(color: string) {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const rgb = Number.parseInt(color.slice(1), 16);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const joint = y % 32 === 0 || (x + (y < 32 ? 0 : 32)) % size === 0;
      const tone = joint ? 0.56 : y < 32 ? 1 : 0.96;
      data.set([((rgb >> 16) & 255) * tone, ((rgb >> 8) & 255) * tone, (rgb & 255) * tone, 255], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
function loadDetail(id:string, detailModels:Map<string,Promise<THREE.Group>>) {
  let task=detailModels.get(id);
  if (!task) {
    task=import('three/examples/jsm/loaders/GLTFLoader.js').then(async ({GLTFLoader})=>{
      const {scene}=await new GLTFLoader().loadAsync(sectionDetails.get(id)!.url);
      const bounds=new THREE.Box3().setFromObject(scene);
      const centre=bounds.getCenter(new THREE.Vector3());
      const grounded=new THREE.Group();
      grounded.add(scene);
      scene.position.sub(new THREE.Vector3(centre.x,bounds.min.y,centre.z));
      grounded.rotation.x=Math.PI/2;
      return grounded;
    }).catch(error=>{detailModels.delete(id);throw error;});
    detailModels.set(id,task);
  }
  return task;
}
export function buildBlock(
  s: CustomSection,
  points: LocalPt[],
  terrain?: StreetStationElevationInput,
  options?: {
    trim: (source: THREE.BufferGeometry) => THREE.BufferGeometry | null;
    fixtureAllowed: (p: { x: number; y: number }) => boolean;
  },
) {
  const group = new THREE.Group();
  group.name = s.name;
  const owned: Array<THREE.BufferGeometry | THREE.Material | THREE.Texture> = [];
  const detailModels = new Map<string, Promise<THREE.Group>>();
  let disposed=false;
  const details: Array<{id:string;at:THREE.Group}> = [];
  const placements: Array<{ type: Fixture; at: THREE.Group }> = [];
  const normals = stationNormals(points),
    dist = [0];
  for (let i = 1; i < points.length; i++)
    dist.push(dist[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  const length = dist[dist.length - 1] ?? 0;
  const cuts = Array.from(new Set([...dist, ...(s.stations ?? []).map((p) => (length * p.at) / 100)])).sort(
    (a, b) => a - b,
  );
  function sample(d: number, offset: number, lift: number) {
    let lo = 0,
      hi = dist.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (dist[mid] > d) hi = mid;
      else lo = mid;
    }
    const t = (d - dist[lo]) / (dist[hi] - dist[lo] || 1);
    const a = points[lo],
      b = points[hi],
      n = normals[lo],
      m = normals[hi];
    const nx = n.x + (m.x - n.x) * t,
      ny = n.y + (m.y - n.y) * t;
    const norm = Math.hypot(nx, ny) || 1;
    const z =
      streetStationElevationAt(terrain, lo, offset) * (1 - t) +
      streetStationElevationAt(terrain, hi, offset) * t;
    return new THREE.Vector3(
      a.x + (b.x - a.x) * t + (nx / norm) * offset,
      a.y + (b.y - a.y) * t + (ny / norm) * offset,
      z + lift + PUBLIC_REALM_STREET_ROAD_SURFACE_LIFT_METERS,
    );
  }
  const surfaces = new Map<string, number[]>();
  function quad(color: string, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
    const vertices = surfaces.get(color) ?? [];
    for (const v of [a, b, c, a, c, d]) vertices.push(v.x, v.y, v.z);
    surfaces.set(color, vertices);
  }
  for (let j = 1; j < cuts.length; j++) {
    const from = cuts[j - 1],
      to = cuts[j];
    if (to - from < 0.0001) continue;
    const start = bandsAt(s, (from / length) * 100 + 1e-8),
      end = bandsAt(s, (to / length) * 100 - 1e-8);
    let x = -s.rightOfWay / 2,
      y = x;
    start.forEach((b, i) => {
      const nx = x + b.width,
        ny = y + end[i].width,
        z = surfaceHeight(b);
      const a = sample(from, x, z),
        bb = sample(to, y, z),
        c = sample(to, ny, z),
        d = sample(from, nx, z);
      quad(isPaver(b.finish) ? b.finish! : bandColor(b), a, bb, c, d);
      if (z) {
        quad('#898d8a', a, bb, sample(to, y, 0), sample(from, x, 0));
        quad('#898d8a', d, c, sample(to, ny, 0), sample(from, nx, 0));
      }
      if (i && (b.type === 'travel_lane' || b.type === 'transit_lane'))
        quad(
          '#f5efce',
          sample(from, x, z + 0.009),
          sample(to, y, z + 0.009),
          sample(to, y + 0.065, z + 0.009),
          sample(from, x + 0.065, z + 0.009),
        );
      x = nx;
      y = ny;
    });
  }
  // One direction symbol and one fixture per interval, including short blocks.
  const intervals = [0, ...(s.stations ?? []).map((p) => (p.at * length) / 100), length];
  for (let j = 1; j < intervals.length; j++) {
    const a = intervals[j - 1],
      b = intervals[j],
      count = Math.max(1, Math.round((b - a) / 18));
    for (let k = 0; k < count; k++) {
      const d = a + ((k + 0.5) * (b - a)) / count;
      if (length < 0.01) continue;
      let x = -s.rightOfWay / 2;
      for (const band of bandsAt(s, (d / length) * 100)) {
        const middle = x + band.width / 2,
          z = surfaceHeight(band);
        const pos = sample(d, middle, z),
          ahead = sample(Math.min(length, d + 0.05), middle, z);
        const angle = Math.atan2(ahead.y - pos.y, ahead.x - pos.x);
        if (band.direction || band.turn) {
          const dirs = band.direction === 'both' ? [1, -1] : [band.direction === 'reverse' ? -1 : 1];
          for (const sign of dirs) {
            const offset = middle + (dirs.length === 2 ? sign * band.width * 0.19 : 0);
            const h = Math.min(0.85, (b - a) / 5),
              w = Math.min(0.28, band.width * 0.18);
            const xy = (along: number, across: number) =>
              sample(d + along * sign, offset + across * sign, z + 0.018);
            quad(
              '#fff5d7',
              xy(-h, -w * 0.24),
              xy(0.2 * h, -w * 0.24),
              xy(0.2 * h, w * 0.24),
              xy(-h, w * 0.24),
            );
            const tip = xy(h, band.turn ? w : 0);
            quad('#fff5d7', xy(0.1 * h, -w), tip, xy(0.1 * h, w), xy(0.1 * h, w));
          }
        }
        const planting =
          band.type === 'boulevard'
            ? 'aspen'
            : band.type === 'median'
              ? 'grass'
              : band.type === 'setback'
                ? 'bearberry'
                : undefined;
        if (!band.figureId && planting && planting !== band.fixture) {
          const at = new THREE.Group();
          at.position.copy(sample(d, middle, z));
          if (!options || options.fixtureAllowed(at.position)) {
            group.add(at);
            placements.push({ type: planting, at });
          }
        }
        const figure=band.figureId ? [{id:band.figureId,position:.5}] : [];
        for(const detail of [...figure,...(band.details ?? []).filter(item=>!item.placement)]) {
          const at=new THREE.Group();
          at.position.copy(sample(d,x+detailCentre(detail,band.width),z));
          at.rotation.z=angle+(sectionDetails.get(detail.id)!.category==='Vehicles' ? Math.PI/2+(band.direction==='reverse'?Math.PI:0) : 0);
          if(!options || options.fixtureAllowed(at.position)) {
            group.add(at);
            details.push({id:detail.id,at});
          }
        }
        if (band.fixture && !band.fixturePlacement) {
          const at = new THREE.Group();
          at.position.copy(sample(d, middle + fixtureOffset(band), z));
          at.rotation.z = angle;
          if (!options || options.fixtureAllowed(at.position)) {
            group.add(at);
            placements.push({ type: band.fixture, at });
          }
        }
        x += band.width;
      }
    }
  }
  for(const item of furnishingLayout(s,length)) {
    const bands=bandsAt(s,item.distance*100/length),band=bands[item.band];
    const left=bands.slice(0,item.band).reduce((x,b)=>x+b.width,-s.rightOfWay/2);
    const detail=item.slot<0?undefined:band.details![item.slot];
    const offset=left+(detail?detailCentre(detail,band.width):band.width/2+fixtureOffset(band));
    const at=new THREE.Group();
    at.position.copy(sample(item.distance,offset,surfaceHeight(band)));
    if(options && !options.fixtureAllowed(at.position))continue;
    const ahead=sample(Math.min(length,item.distance+.05),offset,surfaceHeight(band));
    at.rotation.z=Math.atan2(ahead.y-at.position.y,ahead.x-at.position.x);
    if(detail && sectionDetails.get(detail.id)!.category==='Vehicles')at.rotation.z+=Math.PI/2+(band.direction==='reverse'?Math.PI:0);
    at.name='furnishing-'+item.key;
    group.add(at);
    if(detail)details.push({id:detail.id,at});else placements.push({type:band.fixture!,at});
  }
  for (const [color, vertices] of surfaces) {
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.computeVertexNormals();
    if (options) {
      const trimmed = options.trim(geo);
      if (trimmed !== geo) geo.dispose();
      if (!trimmed) continue;
      geo = trimmed;
    }
    const paver = isPaver(color as Finish) ? finishes[color as Finish] : undefined;
    const texture = paver && paverTexture(paver.color);
    if (texture) {
      const position = geo.getAttribute('position');
      const uv = new Float32Array(position.count * 2);
      for (let i = 0; i < position.count; i++) {
        uv[i * 2] = position.getX(i) / 0.2;
        uv[i * 2 + 1] = position.getY(i) / 0.2;
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      owned.push(texture);
    }
    const mat = new THREE.MeshStandardMaterial({
      name: paver?.label ?? color,
      color: texture ? '#ffffff' : color,
      map: texture ?? null,
      side: THREE.DoubleSide,
      roughness: 0.91,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
    owned.push(geo, mat);
  }
  return {
    group,
    load: () => Promise.all([
      ...placements.map(async p=>p.at.add((await model(p.type)).clone(true))),
      ...details.map(async p=>{
        const {clone}=await import('three/examples/jsm/utils/SkeletonUtils.js');
        if(disposed)return;
        const model=await loadDetail(p.id,detailModels);
        if(!disposed)p.at.add(clone(model));
      }),
    ]),
    dispose: () => {
      disposed=true;
      owned.forEach(o=>o.dispose());
      for(const task of detailModels.values()) void task.then(root=>{
        const resources=new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
        root.traverse(node=>{
          if(!(node instanceof THREE.Mesh))return;
          resources.add(node.geometry);
          for(const mat of Array.isArray(node.material)?node.material:[node.material]) {
            resources.add(mat);
            for(const value of Object.values(mat))if(value instanceof THREE.Texture)resources.add(value);
          }
        });
        resources.forEach(r=>r.dispose());
      }).catch(()=>{});
      detailModels.clear();
    },
  };
}
export async function exportSectionGLB(section: CustomSection, route?: number[][]) {
  const block = buildBlock(section, blockPoints(route));
  try {
    await block.load();
    block.group.rotation.x = -Math.PI / 2;
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const data = await new GLTFExporter().parseAsync(block.group, { binary: true });
    return new Blob([data as ArrayBuffer], { type: 'model/gltf-binary' });
  } finally {
    block.dispose();
  }
}
