import { AmbientLight, Box3, Color, DirectionalLight, Mesh, OrthographicCamera, Scene, Vector3, WebGLRenderer, type Material, Texture } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { detailAsset } from './detailCatalogue';

// One short-lived WebGL context for the entire catalogue, never one per card.
let renderer: WebGLRenderer | undefined;
let release: ReturnType<typeof setTimeout> | undefined;
let queue: Promise<unknown> = Promise.resolve();
const images = new Map<string, Promise<string>>();
export function detailThumbnail(id: string, modelUrl?: string, elevation = false, reverse = false): Promise<string> {
  const asset = detailAsset(id);
  const preview = asset?.appearancePreview?.url ?? asset?.thumbnailUrl;
  if (preview && !elevation) return Promise.resolve(preview);
  const key = elevation ? id + (reverse ? ':reverse-elevation' : ':elevation') : id;
  const cached = images.get(key);
  if (cached) return cached;
  const task = queue.then(async () => {
    const { scene: model } = await new GLTFLoader().loadAsync(modelUrl ?? asset.url);
    try {
      if (release) clearTimeout(release);
      renderer ??= new WebGLRenderer({ alpha: true, antialias: true });
      renderer.setSize(320, 210);
      const scene = new Scene(); scene.background = elevation ? null : new Color('#f1f5f9');
      scene.add(model, new AmbientLight(0xffffff, 2));
      const light = new DirectionalLight(0xffffff, 3); light.position.set(5, 10, 8); scene.add(light);
      const bounds = new Box3().setFromObject(model), size = bounds.getSize(new Vector3()), center = bounds.getCenter(new Vector3());
      const radius = size.length() / 2 || 1, aspect = 320 / 210;
      const camera = new OrthographicCamera(-radius * aspect, radius * aspect, radius, -radius, radius * 0.01, radius * 20);
      camera.position.copy(center).add(new Vector3(1.4, 1, 1.8).normalize().multiplyScalar(radius * 4));
      if(elevation) {
        const vehicle=asset?.category==='Vehicles';
        camera.left=-Math.max(.001,vehicle?size.x:size.z)/2; camera.right=-camera.left;
        camera.top=Math.max(.001,size.y)/2; camera.bottom=-camera.top;
        camera.position.copy(center).add(vehicle?new Vector3(0,0,(reverse?-1:1)*radius*4):new Vector3(radius*4,0,0));
      }
      camera.lookAt(center); camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/webp', 0.85);
    } finally {
      const materials = new Set<Material>(), textures = new Set<Texture>();
      model.traverse(object => { if (object instanceof Mesh) { object.geometry.dispose();
        (Array.isArray(object.material) ? object.material : [object.material]).forEach(m => materials.add(m)); } });
      materials.forEach(m => { Object.values(m).forEach(v => { if (v instanceof Texture) textures.add(v); }); m.dispose(); });
      textures.forEach(t => t.dispose());
      release = setTimeout(() => { renderer?.dispose(); renderer?.forceContextLoss(); renderer = undefined; }, 1500);
    }
  });
  queue = task.catch(() => {});
  images.set(key, task);
  task.catch(() => images.delete(key));
  return task;
}
