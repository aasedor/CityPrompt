import * as T from 'three';
import { TilesRenderer, WGS84_ELLIPSOID } from '3d-tiles-renderer';
import { GoogleCloudAuthPlugin } from '3d-tiles-renderer/core/plugins';
import { GLTFExtensionsPlugin } from '3d-tiles-renderer/three/plugins';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { lens, rad } from '../landing/atlas/sphere';
import { browserKey, file, type Pose } from './corridor';
import { streetFittings } from './streetFittings';
import type { StreetPack } from './streetGeometry';
import { finishPantego, fitRiseSigns } from './pantegoSurface';
import { clearScene } from './liveCircle';
import { verifyBytes } from './drawing';

const hash = 'd82fd27f2b935bc314f63efaec6750f2de5f45ad1d267bafe9d8f064a8a028e1';

// Keep one live tileset for both sides of the comparison. No tile, frame
// or sampled road elevation is exported or persisted.
export function liveRise(canvas: HTMLCanvasElement, pack: StreetPack, initial: Pose, onReady: (credit:string)=>void, fail:()=>void) {
  const renderer = new T.WebGLRenderer({canvas,antialias:true});
  renderer.autoClear = false;
  renderer.setClearColor(0xc2ddf8);
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const tiles = new TilesRenderer(), camera = new T.PerspectiveCamera(60,1,.3,5000);
  const draco = new DRACOLoader().setDecoderPath('./').setWorkerLimit(2);
  const ktx = new KTX2Loader().setTranscoderPath('./').detectSupport(renderer);
  tiles.registerPlugin(new GoogleCloudAuthPlugin({apiToken:browserKey,useRecommendedSettings:true,autoRefreshToken:false}));
  tiles.registerPlugin(new GLTFExtensionsPlugin({dracoLoader:draco,ktxLoader:ktx,autoDispose:false}));
  tiles.errorTarget = 3;
  tiles.downloadQueue.maxJobs = 10;
  tiles.parseQueue.maxJobs = 3;
  tiles.setCamera(camera);
  // Registered C-102 origin in EPSG:3776, transformed to longitude and latitude.
  // City terrain grid at the intersection is approximately 1129.4 m ASL.
  const origin = WGS84_ELLIPSOID.getEastNorthUpFrame(51.16199637214*rad,-114.10242591806*rad,1112.45,
    new T.Matrix4()).multiply(new T.Matrix4().makeRotationX(Math.PI/2)).invert();
  origin.decompose(tiles.group.position,tiles.group.quaternion,tiles.group.scale);
  const terrain = new T.Scene(), overlay = new T.Scene();
  terrain.add(tiles.group);
  tiles.group.updateMatrixWorld(true);
  terrain.fog = new T.FogExp2(0xc2ddf8,.00058);
  const sun = new T.DirectionalLight('#fff8f0',2.33);
  sun.position.set(21,39,25.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536,1536);
  Object.assign(sun.shadow.camera,{left:-34,right:34,top:34,bottom:-34,near:.5,far:110});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -.00015;
  sun.shadow.normalBias = .006;
  const floor = new T.Mesh(new T.PlaneGeometry(45,64),new T.ShadowMaterial({opacity:.42,depthWrite:false,color:'#211f29'}));
  floor.rotation.x = -Math.PI/2;
  floor.receiveShadow = true;
  overlay.add(floor,sun,sun.target,new T.HemisphereLight('#f3f8ff','#e0d4be',1.83));
  let pose=initial, dirty=true, closed=false, fitted=false, ready=false, credit='', active=0, lastFit=0;
  let model: T.Group | undefined, examples: T.Group | undefined, show=false;
  const wake = () => { dirty=true; };
  const abort = new AbortController();
  const fittings = streetFittings(pack.plates,wake);
  const timeout = window.setTimeout(()=>{ if (!closed && !ready) fail(); },42000);
  tiles.addEventListener('tile-visibility-change',wake);
  tiles.addEventListener('load-model',wake);
  tiles.addEventListener('load-error',e=>{ if (!closed && !e.tile && !ready) fail(); });
  fetch(file('r10-pantego.glb'),{signal:abort.signal}).then(r=>verifyBytes(r,hash))
    .then(bytes=>new GLTFLoader().parseAsync(bytes,'')).then(({scene})=>{
      if (closed) return clearScene(scene);
      scene.traverse(m => {
        if (m instanceof T.Mesh) m.castShadow = m.name.startsWith('C102_slab');
      });
      finishPantego(scene);
      try { examples=fitRiseSigns(scene,pack,fittings); }
      catch (error) { clearScene(scene); throw error; }
      examples.visible=show;
      model=scene;
      overlay.add(scene);
      wake();
    }).catch(()=>{ if (!closed) fail(); });
  const ray = new T.Raycaster();
  ray.far = 70;
  function ground() {
    // Coarse Google tiles can span the entire valley and lie below the
    // road. Moving the camera onto that surface can put it underground
    // when the next level arrives. Wait for street detail at this camera.
    if (tiles.visibleTiles.size < 3) return;
    tiles.group.updateMatrixWorld(true);
    const samples: number[] = [];
    for (const [x,z] of [[0,0],[3,1],[-3,-1],[-1,4],[1,-4]]) {
      ray.set(new T.Vector3(x,35,z),new T.Vector3(0,-1,0));
      const y=ray.intersectObject(tiles.group,true)[0]?.point.y;
      if (y != null && Math.abs(y)<8) samples.push(y);
    }
    if (samples.length<3) return;
    const h=samples.sort((a,b)=>a-b)[Math.floor(samples.length/2)];
    if (samples.filter(v=>Math.abs(v-h)<.7).length<3) return;
    // Use a single vertical datum for this near-flat group. Do not drag
    // individual units to a different position based on the imagery.
    overlay.position.y=h+.025;
    camera.position.y=h+22.5;
    fitted=true;
  }
  camera.position.set(-8.99,22.5,-31.25);
  const resize = new ResizeObserver(wake);
  resize.observe(canvas);
  function draw(time:number) {
    if (closed) return;
    active=requestAnimationFrame(draw);
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if (!w||!h||document.hidden) return;
    if (dirty) {
      if (Math.abs(canvas.width-w*renderer.getPixelRatio())>=1 || Math.abs(canvas.height-h*renderer.getPixelRatio())>=1) {
        renderer.setSize(w,h,false);
      }
      camera.aspect=w/h;
      camera.fov=2*Math.atan(lens(pose.fov,w,h)[1])/rad;
      camera.rotation.set(pose.pitch*rad,-pose.yaw*rad,0,'YXZ');
      if (tiles.visibleTiles.size && time-lastFit>200) { ground(); lastFit=time; }
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      tiles.setResolutionFromRenderer(camera,renderer);
    }
    tiles.update();
    if (!dirty) return;
    dirty=!fitted;
    renderer.clear();
    renderer.render(terrain,camera);
    // A loaded tile can be off screen or between levels of detail.
    // Never display a proposal against an empty viewport.
    if (!renderer.info.render.triangles) return;
    const current = [...new Set(tiles.getAttributions().filter(a=>a.type==='string').map(a=>a.value))].sort().join(' · ');
    if (model && fitted && current && tiles.visibleTiles.size) {
      if (!ready || current!==credit) {
        credit=current;
        ready=true;
        tiles.errorTarget=1.85;
        onReady(credit);
      }
      if (pose.split<100) {
        const x=Math.round(w*pose.split/100);
        renderer.setScissor(x,0,w-x,h);
        renderer.setScissorTest(true);
        renderer.clearDepth();
        renderer.render(overlay,camera);
        renderer.setScissorTest(false);
      }
    }
  }
  active=requestAnimationFrame(draw);
  return {
    update(next:Pose, enabled:boolean) { pose=next; show=enabled; if (examples) examples.visible=show; wake(); },
    dispose() {
      closed=true;
      abort.abort();
      cancelAnimationFrame(active);
      clearTimeout(timeout);
      resize.disconnect();
      tiles.dispose();
      draco.dispose();
      ktx.dispose();
      sun.shadow.dispose();
      fittings.dispose();
      clearScene(overlay);
      renderer.dispose();
    },
  };
}
