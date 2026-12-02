import { junctionFurniture } from './junctionFurniture';
import { clearFailedNativeStreetLoads } from '@/components/viewer/globe/nativeStreetAssets';
import { disposeStreetInstances } from '@/components/viewer/globe/nativeStreetInstances';
import { cornersFor, sweptPreview, type CornerSettings, type CornerVehicle } from '@/components/viewer/globe/streetCornerReturn';
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { classify, selectableProfiles as profiles, fourWayModel } from './fourWay';

const select = (id: string) => document.querySelector<HTMLSelectElement>('#' + id)!;
const arms=select('arms');
const first = select('first'), second = select('second'), angle = document.querySelector<HTMLInputElement>('#angle')!;
for (const field of [first, second]) for (const p of profiles)
  field.add(new Option(p.title + ' · ' + p.widthM + ' m', p.id));
first.value = 'student_school_street_v1';
second.value = 'student_quiet_residential_street_v1';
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
const cornerSelect=select('corner'), vehicle=select('vehicle');
const radius=document.querySelector<HTMLInputElement>('#radius')!, sweep=document.querySelector<HTMLInputElement>('#sweep')!;
let edits:Record<string,CornerSettings>={};
const pairing=()=>[first.value,second.value,angle.value,...(arms.value==='3'?['T']:[])].join('/');
let overlay=new T.Group();
let selectable:Array<{key:string;x:number;y:number}>=[];
let furniture = new T.Group();
let revision = 0;
async function update() {
  const a = profiles.find(p => p.id === first.value)!, b = profiles.find(p => p.id === second.value)!;
  const currentRevision = ++revision;
  download.disabled = true;
  if(!angle.reportValidity() || angle.value==='')return;
  const result = classify(a,b,Number(angle.value),arms.value==='3'?3:4);
  const layout=result.layout, design=layout?.cornerDesign;
  if(design)design.settings=edits[pairing()];
  const corners=layout?cornersFor(layout):[];
  const prior=cornerSelect.value;
  cornerSelect.replaceChildren(...corners.map((c,i)=>new Option('Corner '+String.fromCharCode(65+i),c.key)));
  if(corners.some(c=>c.key===prior))cornerSelect.value=prior;
  const current=corners.find(c=>c.key===cornerSelect.value);
  document.querySelector<HTMLFieldSetElement>('#corners')!.disabled=!current;
  scene.remove(overlay);
  overlay.traverse(o=>{if(o instanceof T.Line){o.geometry.dispose();o.material.dispose();}});
  overlay=new T.Group();selectable=[];
  let message='';
  if(current && layout){
    const shear=layout.shear??0, cs=Math.cos(layout.bearing), sn=Math.sin(layout.bearing);
    const world=(x:number,y:number)=>new T.Vector3(cs*x-sn*y,sn*x+cs*y,.28);
    for(const c of corners){const [u,v]=c.arc[8],p=world(u+shear*v,v);selectable.push({key:c.key,x:p.x,y:p.y});}
    const line=(p:T.Vector3[],color:string)=>overlay.add(new T.Line(new T.BufferGeometry().setFromPoints(p),new T.LineBasicMaterial({color})));
    line(current.arc.map(([u,v])=>world(u+shear*v,v)),'#c58216');
    radius.value=String(current.requested);vehicle.value=current.vehicle;
    document.querySelector('output')!.value=current.requested.toFixed(2)+' m';
    const preview=sweptPreview(current,layout,current.vehicle);
    if(sweep.checked)for(const p of preview.poses.filter((_,i)=>i%2===0))line([...p,p[0]].map(([x,y])=>world(x,y)),preview.conflict?'#db492c':'#187b72');
    message=current.requested>current.maximum?'Radius exceeds available space. Preview limited to '+current.maximum.toFixed(2)+' m.':
      preview.conflict?'Selected vehicle conflicts with a curb, median, opposing lane or assumed steering limit.':'Selected rigid vehicle clears the sampled curb and median.';
    if(current.landingRoom<1.5)message+=' Check landing space behind the ramp.';
    if(sweep.checked)for(const [x,y] of preview.hits)line([world(x-.12,y-.12),world(x+.12,y+.12)],'#f63921');
    scene.add(overlay);
  }
  scene.remove(furniture);
  disposeStreetInstances(furniture);
  furniture = new T.Group();
  scene.remove(model);
  model.traverse(obj => { if (obj instanceof T.Mesh) { obj.geometry.dispose(); obj.material.dispose(); } });
  model = fourWayModel(result); scene.add(model);
  status.textContent = result.layout ? message || result.status
    : result.status + '. This combination has no joined surface in the native section renderer.';
  render();
  if (!result.layout) return;
  const surfaceMessage = status.textContent;
  status.textContent += ' Loading street details…';
  try {
    const details = await junctionFurniture(result);
    if (currentRevision !== revision) { disposeStreetInstances(details); return; }
    furniture = details;
    scene.add(details);
    status.textContent = surfaceMessage + (details.children.length ? '' : ' No authored furniture placed on these approaches.');
    download.disabled = false;
    render();
  } catch {
    clearFailedNativeStreetLoads();
    if (currentRevision === revision) status.textContent = 'Street details could not be loaded. Reselect the street to retry.';
  }
}
for (const field of [first,second,angle,arms]) field.onchange = update;
for(const input of [cornerSelect,sweep])input.onchange=update;
function edit(){const k=pairing();edits[k]={...edits[k],[cornerSelect.value]:{radius:+radius.value,vehicle:vehicle.value as CornerVehicle,presetVersion:1}};update();}
radius.oninput=edit;vehicle.onchange=edit;
let down=[0,0];
canvas.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY];});
canvas.addEventListener('pointerup',e=>{
  if(Math.hypot(e.clientX-down[0],e.clientY-down[1])>4)return;
  const r=canvas.getBoundingClientRect(),ray=new T.Raycaster();
  ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
  const hit=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,0,1),-.28),new T.Vector3());
  if(!hit)return;
  const near=selectable.slice().sort((a,b)=>Math.hypot(hit.x-a.x,hit.y-a.y)-Math.hypot(hit.x-b.x,hit.y-b.y))[0];
  if(near && Math.hypot(hit.x-near.x,hit.y-near.y)<6){cornerSelect.value=near.key;update();}
});
save.onclick = () => {
  try { localStorage.setItem(savedKey, JSON.stringify([first.value,second.value,angle.value,edits,arms.value])); status.textContent += ' · Saved on this device.'; }
  catch { status.textContent = 'Device storage unavailable.'; }
};
try {
  const [a,b,d,stored,count] = JSON.parse(localStorage.getItem(savedKey) || '[]');
  if (profiles.some(p=>p.id===a) && profiles.some(p=>p.id===b) && Number.isFinite(Number(d)) && +d>=0 && +d<=180) {
    arms.value=count==='3'?'3':'4'; first.value=a; second.value=b; angle.value=d; if(stored && typeof stored==='object')edits=stored;
  }
} catch { /* Start with the default pair when storage is unavailable. */ }
download.onclick = async () => {
  const group = new T.Group(); group.rotation.x = -Math.PI / 2; group.add(model.clone(), furniture.clone());
  try {
    const bytes = await new GLTFExporter().parseAsync(group, {binary:true});
    const link = document.createElement('a'); link.download = arms.value==='3'?'t-junction.glb':'four-way-junction.glb';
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
