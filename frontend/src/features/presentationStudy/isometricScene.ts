import * as T from 'three';
import type { TilesRenderer } from '3d-tiles-renderer';
import {
  getDirect3DProposalRole,
  isExcludedFromDirect3DCapture,
} from '@/components/viewer/globe/direct3dCapture';
import { withUnmaskedSpatialTiles } from '@/components/viewer/globe/TileSpatialMaskPlugin';
import { setCamera, type View, type Frame, type Size, type Point } from './isometricCamera';

export interface IsometricSource {
  renderer: T.WebGLRenderer;
  scene: T.Scene;
  tiles: TilesRenderer | null;
  longitude: number;
  latitude: number;
  height: number;
}

// Only transient, synchronous visibility edits. Leave shared objects, the
// editor camera and the active site's clipping state untouched between frames.
export function renderPhases(
  scene: T.Scene,
  tiles: T.Object3D | null,
  compare: boolean,
  draw: (existing: boolean) => void,
  withoutDesign?: () => void,
) {
  const hidden: T.Object3D[] = [],
    proposal: T.Object3D[] = [];
  const previousFog = scene.fog;
  try {
    scene.fog = null;
    scene.traverseVisible((o) => {
      if (!('material' in o)) return;
      if (isExcludedFromDirect3DCapture(o)) hidden.push(o);
      else if (compare && getDirect3DProposalRole(o)) proposal.push(o);
    });
    for (const o of hidden) o.visible = false;
    draw(false);
    if (compare) {
      for (const o of proposal) o.visible = false;
      // Keep the same tile clipping while measuring the visible proposal.
      // Unmasking the site here would misclassify removed context as design.
      withoutDesign?.();
      withUnmaskedSpatialTiles(tiles, () => draw(true));
    }
  } finally {
    for (const o of [...hidden, ...proposal]) o.visible = true;
    scene.fog = previousFog;
  }
}

// Compare uncompressed pixels from synchronous draws. This respects depth,
// cutouts and transparent surfaces and avoids JPEG ringing around silhouettes.
export function packVisibleDesign(
  design: Uint8ClampedArray,
  context: Uint8ClampedArray,
  mask: Uint8Array,
) {
  if (design.length !== context.length || mask.length * 32 !== design.length)
    throw Error('Invalid 360° visibility mask dimensions.');
  mask.fill(0);
  for (let p = 0, j = 0; j < design.length; p++, j += 4) {
    if (design[j] !== context[j] || design[j + 1] !== context[j + 1] || design[j + 2] !== context[j + 2])
      mask[p >> 3] |= 128 >> (p & 7);
  }
}

// Render into private targets on the existing WebGL context. Print uses
// depth discontinuities for silhouettes, retaining the project's real textures.
const vertexShader = 'varying vec2 v; void main(){v=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,0.,1.);}';
const fragmentShader = `
varying vec2 v;
uniform sampler2D beauty,depthMap;
uniform vec2 pixel,pick;
uniform float range,metres;
uniform bool documentary,readDepth;
float z(vec2 p){return texture2D(depthMap,p).r*range;}
void main(){
 if(readDepth){
  float h=floor(texture2D(depthMap,pick).r*16777215.+.5);
  gl_FragColor=vec4(floor(h/65536.),mod(floor(h/256.),256.),mod(h,256.),255.)/255.;
  return;
 }
 vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);
 float d=z(v);
 float diff=abs(2.*d-z(v+dx)-z(v-dx))+abs(2.*d-z(v+dy)-z(v-dy));
 float edge=smoothstep(.6,3.2,diff/max(metres,.65));
 vec3 c=texture2D(beauty,v).rgb;
 c=pow(max(c,vec3(0.)),vec3(1./2.2));
 if(documentary){
   float l=dot(c,vec3(.2126,.7152,.0722));
   vec3 film=mix(vec3(l),c,.9);
   film=(film-.42)*1.075+.42;
   gl_FragColor=vec4(film*vec3(1.02,1.,.971)+vec3(.009,.012,.02),1.);
   return;
 }
 float light=dot(c,vec3(.23,.66,.11));
 vec3 paper=vec3(1.,.978,.915);
 vec3 paint=mix(c,vec3(light),.13)*vec3(.94,.89,.81)+vec3(.063,.075,.083);
 vec3 base=mix(paint,paper,.085);
 vec3 ink=vec3(.114,.157,.152);
 gl_FragColor=vec4(mix(base,ink,edge*.49),1.);
}
`;

export function createIsometricScene(
  source: IsometricSource,
  frame: Frame,
  canvases: HTMLCanvasElement[],
  refresh: () => void,
) {
  const { renderer, scene, tiles } = source;
  const contexts = canvases.map((c) => c.getContext('2d', { alpha: false }));
  if (contexts.some((c) => !c)) throw new Error('Canvas unavailable');
  const iso = new T.OrthographicCamera(),
    photo = new T.PerspectiveCamera();
  let camera: T.OrthographicCamera | T.PerspectiveCamera = photo;
  const screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const output = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });

  const probe = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const targets = canvases.map(
    () =>
      new T.WebGLRenderTarget(1, 1, {
        depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
      }),
  );
  const uniforms = {
    beauty: { value: targets[0].texture },
    depthMap: { value: targets[0].depthTexture },
    pixel: { value: new T.Vector2() },
    pick: { value: new T.Vector2() },
    range: { value: 1 },
    metres: { value: 1 },
    documentary: { value: true },
    readDepth: { value: false },
  };
  const post = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    }),
  );
  post.frustumCulled = false;
  let image: ImageData | undefined;
  let registered = false;
  function bind(index: number) {
    uniforms.depthMap.value = targets[index].depthTexture;
    uniforms.beauty.value = targets[index].texture;
  }
  function isolated(callback: () => void) {
    const prior = renderer.getRenderTarget(),
      clear = renderer.autoClear;
    const face = renderer.getActiveCubeFace(),
      level = renderer.getActiveMipmapLevel();
    try {
      renderer.autoClear = true;
      callback();
    } finally {
      renderer.setRenderTarget(prior, face, level);
      renderer.autoClear = clear;
    }
  }

  type CaptureOptions = {
    pose?: (camera: T.PerspectiveCamera) => void;
    exact?: boolean;
    designMask?: Uint8Array;
  };
  function prepare(view: View, size: Size, options?: CaptureOptions) {
    const next = view.documentary ? photo : iso;
    if (registered && camera !== next) tiles?.deleteCamera(camera);
    const changed = camera !== next;
    camera = next;
    setCamera(camera, view, frame, size);
    if (options?.pose) options.pose(photo);
    if (tiles) {
      if (!registered || changed) tiles.setCamera(camera);
      if (!registered) {
        registered = true;
        tiles.addEventListener('tile-visibility-change', refresh);
        tiles.addEventListener('tiles-load-end', refresh);
      }
      tiles.setResolution(camera, size.width, size.height);
    }
  }
  function render(view: View, size: Size, compare: boolean, moving: boolean, options?: CaptureOptions) {
    if (renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
    const density = options?.exact
      ? 1
      : Math.min(
          moving ? 0.8 : Math.min(2, window.devicePixelRatio || 1),
          Math.sqrt((moving ? 560000 : 2800000) / (size.width * size.height)),
        );
    const w = Math.max(1, Math.round(size.width * density)),
      h = Math.max(1, Math.round(size.height * density));
    prepare(view, size, options);
    if (!image || image.width !== w || image.height !== h) image = new ImageData(w, h);
    const frameImage = image;
    output.setSize(w, h);
    uniforms.range.value = camera.far - camera.near;
    uniforms.metres.value = view.width / w;
    uniforms.pixel.value.set(1 / w, 1 / h);
    uniforms.documentary.value = view.documentary;
    function renderPixels(index: number) {
      const target = targets[index];
      target.setSize(w, h);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      bind(index);
      renderer.setRenderTarget(output);
      renderer.render(post, screen);
      renderer.readRenderTargetPixels(output, 0, 0, w, h, new Uint8Array(frameImage.data.buffer));
    }

    const mask = options?.designMask;
    let proposal: Uint8ClampedArray;
    const draw = (existing: boolean) => {
      const index = existing ? 1 : 0;
      const canvas = canvases[index];
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      renderPixels(index);
      if (mask && !existing) proposal = frameImage.data.slice();
      contexts[index]!.putImageData(frameImage, 0, 0);
    };
    const withoutDesign = mask
      ? () => {
          // Reuse the second target before drawing the independent existing map.
          renderPixels(1);
          packVisibleDesign(proposal, frameImage.data, mask);
        }
      : undefined;
    isolated(() => renderPhases(scene, tiles?.group ?? null, compare, draw, withoutDesign));
  }

  function heightAt(p: Point, size: Size, existing: boolean) {
    if (!image) return 0;
    const u = p.x / size.width,
      v = 1 - p.y / size.height;
    const rgba = new Uint8Array(4);
    bind(existing ? 1 : 0);
    uniforms.pick.value.set(u, v);
    uniforms.readDepth.value = true;
    try {
      isolated(() => {
        renderer.setRenderTarget(probe);
        renderer.render(post, screen);
        renderer.readRenderTargetPixels(probe, 0, 0, 1, 1, rgba);
      });
    } finally {
      uniforms.readDepth.value = false;
    }
    const d = (rgba[0] * 65536 + rgba[1] * 256 + rgba[2]) / 16777215;
    if (d <= 0 || d >= 1) return 0;
    let ndc = d * 2 - 1;
    if (camera === photo && renderer.capabilities.logarithmicDepthBuffer) {
      const distance = Math.pow(1 + photo.far, d) - 1;
      ndc = new T.Vector3(0, 0, -distance).applyMatrix4(photo.projectionMatrix).z;
    }
    return new T.Vector3(u * 2 - 1, v * 2 - 1, ndc).unproject(camera).sub(frame.centre).dot(frame.up);
  }

  function dispose() {
    if (tiles && registered) {
      tiles.removeEventListener('tile-visibility-change', refresh);
      tiles.removeEventListener('tiles-load-end', refresh);
      tiles.deleteCamera(camera);
      registered = false;
    }
    post.geometry.dispose();
    post.material.dispose();
    output.dispose();
    probe.dispose();
    for (const target of targets) target.dispose();
  }
  return { prepare, render, heightAt, dispose };
}
