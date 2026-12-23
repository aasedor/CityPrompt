import { streetFittings } from './streetFittings';
import * as T from 'three';

// Local metres, east and south. A camera correction applies to the complete sheet.
// The renderer never fits individual units to the photograph.
export type XY = [number, number];
type Face = ['flex' | 'right' | 'ped' | 'marker', number | null];
export type Slab = {
  c: XY; rings: XY[][]; post?: string; faces?: Face[];
  basis?: 'photo' | 'example'; yellowPost?: boolean;
};
export interface StreetPhoto {
  date: string; id: string; pos: XY; pose: [number, number, number];
  credit: 'Google' | 'City of Calgary TMC';
}
export type Fit = [number, number, number, number, number, number];
export interface Station {
  k: string; sheet: number; name: string; groups: string[];
  date: string; id: string; eye: Fit; pose: [number, number, number]; sun: XY;
  existingPosts?: string[];
  photo?: StreetPhoto;
}
export interface StreetPack {
  cameras: Station[];
  sheets: Record<number, string[]>;
  geometry: Record<string, Slab[]>;
  plates: string[];
  crossings: Record<number, XY[][]>;
}
export const radians = Math.PI / 180;
// The photo's zoom is relative to width. In portrait mode the panorama
// stops widening when the vertical field reaches 90 degrees.
export const minimumZoom = (w: number, h: number) => Math.max(0, 1 + Math.log2(h / w));
export function streetLens(width: number, height: number, zoom: number) {
  const focal = width * Math.pow(2, Math.max(minimumZoom(width, height), zoom) - 2);
  return {
    vertical: 2 * Math.atan(height / (2 * focal)) / radians,
    horizontal: 2 * Math.atan(width / (2 * focal)) / radians,
  };
}

function pavementTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!, map = ctx.createImageData(256, 256);
  let seed = 3824;
  for (let i = 0; i < map.data.length; i += 4) {
    seed = Math.imul(1664525, seed) + 1013904223 | 0;
    const v = (seed >>> 24) / 255;
    const x = (i / 4) % 256, y = Math.floor(i / 1024);
    const tone = 5*Math.sin(.13*x + .19*y) + 3*Math.sin(.21*x - .03*y);
    map.data.fill(v < .055 ? 134 + tone : 216 + v * 36 + tone, i, i + 3); map.data[i + 3] = 255;
  }
  ctx.putImageData(map, 0, 0);
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace;
  return t;
}

export function curbLayer(canvas: HTMLCanvasElement, pack: StreetPack, site: Station) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
  renderer.setClearColor(0, 0);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(60, 1, .16, 140);
  const [x, z, height, correction, gx, gz] = site.eye;
  const [sx, sz] = site.sun;
  const base = new T.Group();
  base.matrixAutoUpdate = false;
  base.matrix.set(1,0,0,0, gx,1,gz,0, 0,0,1,0, 0,0,0,1);
  scene.add(base);
  const light = new T.DirectionalLight(0xfff8e8, 1.85);
  light.position.set(-sx, 1, -sz);
  scene.add(new T.HemisphereLight(0xfffefa, 0xc2c0b6, 1.86), light);
  const grit = pavementTexture();
  const fittings = streetFittings(pack.plates, () => renderer.render(scene, camera));
  const examples = new T.Group();
  examples.visible = false;
  base.add(examples);
  let target = base;
  const materials = new Set<T.Material>();
  const mat = (color: string, map: T.Texture | null = null) => {
    const m = new T.MeshLambertMaterial({ color, map, side: T.DoubleSide });
    materials.add(m); return m;
  };
  // The side darkens at the pavement line. Use material shading so
  // the original drawing outline and 150 mm extrusion stay intact.
  const yellow = mat('#fad46b', grit), edge = mat('#edbf60', grit), dark = mat('#4a4c50');
  edge.onBeforeCompile = shader => {
    shader.vertexShader = 'varying float heightOnSlab;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nheightOnSlab=position.y;');
    shader.fragmentShader = 'varying float heightOnSlab;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= .52+.48*smoothstep(.0,.125,heightOnSlab);');
  };
  edge.customProgramCacheKey = () => 'street-curb-edge-v1';
  const ink = new T.MeshBasicMaterial({ color: '#f6f5ef', transparent: true, opacity: .88, map: grit });
  materials.add(ink);
  const shadow = (a: number) => {
    const m = new T.MeshBasicMaterial({ color: '#281e1a', transparent: true, opacity: a, depthWrite: false, side: T.DoubleSide });
    materials.add(m); return m;
  };
  const soft = shadow(.14), hard = shadow(.34), contact = shadow(.46);
  const add = (g: T.BufferGeometry, material: T.Material | T.Material[], u: number, y: number, v: number, yaw = 0) => {
    const obj = new T.Mesh(g, material);
    obj.position.set(u - x, y, v - z);
    obj.rotation.y = yaw;
    target.add(obj);
    return obj;
  };
  function path(ring: XY[], c: XY) {
    return new T.Shape(ring.map(q => new T.Vector2(q[0] - c[0], c[1] - q[1])));
  }
  function plane(ring: XY[], c: XY, m: T.Material, y: number, dx = 0, dz = 0, scale = 1) {
    const g = new T.ShapeGeometry(path(ring, c));
    g.rotateX(-Math.PI / 2);
    add(g, m, c[0] + dx, y, c[1] + dz).scale.set(scale,1,scale);
  }
  function cylinder(c: XY, r: number, low: number, high: number, material: T.Material) {
    add(new T.CylinderGeometry(r, r, high-low, 16), material, c[0], (high+low)/2, c[1]);
  }
  function shade(c: XY, h: number, w: number, start = .15, dirX = 1, dirZ = 0) {
    const ring: XY[] = [];
    for (const [a, y] of [[1, start],[1,h],[-1,h],[-1,start]]) {
      ring.push([c[0] + y*sx + a*w/2*dirX, c[1] + y*sz + a*w/2*dirZ]);
    }
    plane(ring, c, hard, .004);
  }
  for (const name of site.groups) for (const slab of pack.geometry[name]) {
    const { c, rings, faces } = slab;
    for (const ring of rings) {
      const shape = path(ring,c);
      const g = new T.ExtrudeGeometry(shape, {depth:.15,bevelEnabled:false,steps:1});
      g.rotateX(-Math.PI/2);
      add(g,[yellow,edge],c[0],0,c[1]);
      plane(ring,c,contact,.002,0,0,1.038);
      plane(ring,c,hard,.003,.15*sx,.15*sz);
      plane(ring,c,soft,.001,.14*sx,.14*sz,1.12);
    }
    let axis = [1,0], length = 0;
    for (const a of rings[0]) for (const b of rings[0]) {
      const dist = Math.hypot(a[0]-b[0],a[1]-b[1]);
      if (dist > length) { axis = [(a[0]-b[0])/dist,(a[1]-b[1])/dist]; length=dist; }
    }
    for (const offset of [-.73,.73]) cylinder([c[0]+axis[0]*offset,c[1]+axis[1]*offset],.023,.15,.154,dark);
    // A matched post already in the capture must not receive a duplicate face.
    if (faces?.length && !(slab.post && site.existingPosts?.includes(slab.post))) {
      target = slab.basis === 'example' ? examples : base;
      const { group, high } = fittings.build(slab);
      group.position.set(c[0]-x,.15,c[1]-z);
      // The road plane can slope. Counteract its shear so posts remain plumb.
      group.matrixAutoUpdate = false;
      group.matrix.set(1,0,0,c[0]-x, -gx,1,-gz,.15, 0,0,1,c[1]-z, 0,0,0,1);
      target.add(group);
      // Contact at the foot belongs to the same layer as its post.
      const foot = new T.CircleGeometry(.145,24);
      foot.rotateX(-Math.PI/2);
      add(foot,soft,c[0]+.024*sx,.152,c[1]+.024*sz);
      const len = Math.hypot(sx, sz) || 1;
      shade(c,high,.069,.15,sz/len,-sx/len);
      for (const [i,[kind, angle]] of faces.entries()) {
        if (angle == null || faces.slice(0,i).some(f => f[0] === kind)) continue;
        const heading = angle * radians;
        const y = kind === 'ped' ? 2.83 : kind === 'marker' ? 1.51 : 1.39;
        const half = kind === 'marker' || kind === 'ped' ? .45 : .375;
        const w = kind === 'ped' ? .75 : kind === 'marker' ? .30 : .60;
        shade(c,y+half,w,y-half,Math.cos(heading),Math.sin(heading));
      }
      target = base;
    }
  }
  for (const ring of pack.crossings[site.sheet] ?? []) {
    if (!site.groups.includes('Drive crossing') && !site.groups.includes('Place median')) continue;
    if (ring.length === 2) {
      // Line endpoints from C-104. The display stroke is illustrative.
      const [[u, v],[t, w]] = ring;
      const scale = .06 / Math.hypot(u-t, v-w);
      const a = (w-v)*scale, b = (u-t)*scale;
      plane([[u+a,v+b],[u-a,v-b],[t-a,w-b],[t+a,w+b]],ring[0],ink,.007);
    } else plane(ring,ring[0],ink,.006);
  }
  camera.position.set(0,height,0);
  let closed = false;
  return {
    showExamples(on: boolean) {
      if (closed || examples.visible === on) return;
      examples.visible = on;
      renderer.render(scene,camera);
    },
    draw(yaw: number, pitch: number, zoom: number) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (closed || !w || !h) return;
      const factor = Math.min(2, Math.max(1.5, devicePixelRatio), 3200 / Math.max(w,h));
      const width=Math.round(w*factor), high=Math.round(h*factor);
      if (canvas.width!==width || canvas.height!==high) renderer.setSize(width, high, false);
      camera.aspect = w/h;
      camera.fov = streetLens(w,h,zoom).vertical;
      camera.rotation.set(pitch*radians,-(yaw+correction)*radians,0,'YXZ');
      camera.updateProjectionMatrix();
      renderer.render(scene,camera);
    },
    dispose() {
      closed = true;
      base.traverse(o => { if (o instanceof T.Mesh) o.geometry.dispose(); });
      for (const m of materials) m.dispose();
      grit.dispose();
      fittings.dispose();
      renderer.dispose();
    },
  };
}
