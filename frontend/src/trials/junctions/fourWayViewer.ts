import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { classify, profiles, fourWayModel } from './fourWay';

const select = (id: string) => document.querySelector<HTMLSelectElement>('#' + id)!;
const first = select('first'), second = select('second'), angle = select('angle');
for (const field of [first, second]) for (const p of profiles)
  field.add(new Option(p.title + ' · ' + p.widthM + ' m', p.id));
first.value = 'calgary_arterial_4lane_50_manual_v1';
second.value = 'calgary_collector_manual_v1';
const savedKey = 'cityprompt-four-way-study-v1';
const status = document.querySelector<HTMLElement>('#status')!;
const save = document.querySelector<HTMLButtonElement>('#save')!;
const download = document.querySelector<HTMLButtonElement>('#export')!;
const canvas = document.querySelector('canvas')!;
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
const scene = new T.Scene();
scene.background = new T.Color('#ccdac8');
const camera = new T.OrthographicCamera(-48,48,48,-48,.1,500);
camera.up.set(0,0,1); camera.position.set(22,-45,97);
const controls = new OrbitControls(camera, canvas);
controls.maxPolarAngle = Math.PI * .48; controls.update();
scene.add(new T.HemisphereLight(0xffffff, 0xcac6b6, 2.3));
const render = () => renderer.render(scene,camera);
controls.addEventListener('change', render);
let model = new T.Group();
function update() {
  const a = profiles.find(p => p.id === first.value)!, b = profiles.find(p => p.id === second.value)!;
  const result = classify(a,b,Number(angle.value));
  scene.remove(model);
  model.traverse(obj => { if (obj instanceof T.Mesh) { obj.geometry.dispose(); obj.material.dispose(); } });
  model = fourWayModel(result); scene.add(model);
  status.textContent = result.layout ? 'Four connected arms · ' + model.children.length + ' surface meshes'
    : result.status + '. This combination has no joined surface in the native section renderer.';
  download.disabled = !result.layout;
  render();
}
for (const field of [first,second,angle]) field.onchange = update;
save.onclick = () => {
  try { localStorage.setItem(savedKey, JSON.stringify([first.value,second.value,angle.value])); status.textContent += ' · Saved on this device.'; }
  catch { status.textContent = 'Device storage unavailable.'; }
};
try {
  const [a,b,d] = JSON.parse(localStorage.getItem(savedKey) || '[]');
  if (profiles.some(p=>p.id===a) && profiles.some(p=>p.id===b) && Array.from(angle.options).some(o=>o.value===d)) {
    first.value=a; second.value=b; angle.value=d;
  }
} catch { /* Start with the default pair when storage is unavailable. */ }
download.onclick = async () => {
  const group = new T.Group(); group.rotation.x = -Math.PI / 2; group.add(model.clone());
  try {
    const bytes = await new GLTFExporter().parseAsync(group, {binary:true});
    const link = document.createElement('a'); link.download = 'four-way-junction.glb';
    link.href = URL.createObjectURL(new Blob([bytes as ArrayBuffer])); link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  } catch { status.textContent = 'Export failed. The trial remains open.'; }
};
new ResizeObserver(()=>{
  const {width,height} = canvas.getBoundingClientRect();
  const half = Math.max(46,52 * height / width);
  camera.top=half; camera.bottom=-half; camera.right=half*width/height; camera.left=-camera.right;
  camera.updateProjectionMatrix(); renderer.setSize(width,height,false); render();
}).observe(canvas);
update();
