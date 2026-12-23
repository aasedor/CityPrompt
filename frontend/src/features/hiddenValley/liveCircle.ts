import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { file } from './corridor';
import { verifyBytes } from './drawing';
import { radians, streetLens } from './streetGeometry';

// R7 temporary C-106 mesh. Identical sign textures share buffer views.
// Camera calibration is for the original June 2021 panorama at its true
// optical centre. Do not apply the translated camera from the offline study.
export const circleEye = [188.206691 - 5.4301 - 9.979154, .845348 - 4.8302 - 5.64605] as const;
const hash = 'e07c4a3dd7245ab62c8c37f8b3f13df4330668aa502049b835638c8a9aadedc7';

export function clearScene(root: T.Object3D) {
  root.traverse(o => {
    if (!(o instanceof T.Mesh)) return;
    o.geometry.dispose();
    for (const mat of [o.material].flat()) {
      for (const item of Object.values(mat)) if (item instanceof T.Texture) item.dispose();
      mat.dispose();
    }
  });
}

export async function circleOverlay(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const bytes = await verifyBytes(await fetch(file('crossing.glb'), { signal }),hash);
  const { scene } = await new GLTFLoader().parseAsync(bytes,'');
  if (signal.aborted) { clearScene(scene); throw Error('Camera switched'); }
  const renderer = new T.WebGLRenderer({ canvas, alpha:true, antialias:true });
  renderer.setClearColor(0,0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const world = new T.Scene(), camera = new T.PerspectiveCamera(50,1,.24,145);
  const correction = new T.Quaternion().setFromEuler(
    new T.Euler(.013488,1.698384*radians,.001584,'YXZ')).invert();
  camera.position.set(-9.979154,2.54658,-5.64605);
  scene.position.set(5.4301,0,4.8302);
  scene.traverse(m => {
    if (!(m instanceof T.Mesh)) return;
    m.castShadow = !m.name.includes('shadow');
    m.receiveShadow = m.name.startsWith('C106_slab');
    if (m.material.map) m.material.map.anisotropy = 4;
  });
  const light = new T.DirectionalLight('#fff3dd',2.45);
  light.position.set(-14,35,17);
  light.castShadow = true;
  light.shadow.mapSize.setScalar(1536);
  Object.assign(light.shadow.camera,{left:-23,right:23,top:24,bottom:-24,near:1,far:95});
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.normalBias=.006;
  light.shadow.bias=-.00012;
  const floor = new T.Mesh(new T.PlaneGeometry(55,55),new T.ShadowMaterial({opacity:.39,depthWrite:false}));
  floor.rotation.x = -Math.PI/2;
  floor.position.y = .001;
  floor.receiveShadow = true;
  world.add(scene, floor, light, new T.HemisphereLight('#f3f8ff','#ddd3bf',2.15));
  return {
    showExamples() { /* Circle uses only the six matched supports. */ },
    draw(yaw: number, pitch: number, zoom: number) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const factor = Math.min(2,Math.max(1.5,devicePixelRatio),3200/Math.max(w,h));
      const width = Math.round(w*factor), height = Math.round(h*factor);
      if (canvas.width !== width || canvas.height !== height) renderer.setSize(width,height,false);
      camera.aspect = w/h;
      camera.fov = streetLens(w,h,zoom).vertical;
      camera.rotation.set(pitch*radians,-yaw*radians,0,'YXZ');
      camera.quaternion.premultiply(correction);
      camera.updateProjectionMatrix();
      renderer.render(world,camera);
    },
    dispose() { light.shadow.dispose(); clearScene(world); renderer.dispose(); },
  };
}
