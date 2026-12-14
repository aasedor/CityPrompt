import * as T from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {build, initial, valid, type Trial} from './geometry';
const el=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E;
const scene=new T.Scene();scene.background=new T.Color('#e2e9e4');
const renderer=new T.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));el('view').append(renderer.domElement);
const camera=new T.OrthographicCamera(-50,50,50,-50,.1,500);camera.up.set(0,0,1);camera.position.set(38,-68,84);
const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,6,0);controls.maxPolarAngle=Math.PI*.49;controls.update();
scene.add(new T.HemisphereLight(0xffffff,0xe8e4d3,2.1));const sun=new T.DirectionalLight(0xffffff,2);sun.position.set(-24,-40,80);scene.add(sun);
const floor=new T.Mesh(new T.PlaneGeometry(600,600),new T.MeshStandardMaterial({color:'#b6c5ac'}));floor.position.z=-.03;scene.add(floor);
let state={...initial}, model=new T.Group();const history:Trial[]=[];
function render(){renderer.render(scene,camera)}
function update(){
 scene.remove(model);model.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();o.material.dispose()}});model=new T.Group();
 for(const layer of build(state)){
  const shapes=layer.polygons.map(poly=>{const ring=(p:number[][])=>p.map(([x,y])=>new T.Vector2(x,y));const shape=new T.Shape(ring(poly[0]));shape.holes=poly.slice(1).map(p=>new T.Path(ring(p)));return shape});
  const mesh=new T.Mesh(new T.ExtrudeGeometry(shapes,{depth:layer.depth,bevelEnabled:false}),new T.MeshStandardMaterial({color:layer.color}));mesh.position.z=layer.z;mesh.name=layer.name;model.add(mesh);
 }
 scene.add(model);el<HTMLSelectElement>('scene').value=state.scene;
 for(const [key,out] of [['radius','r'],['station','s'],['sidewalk','w']] as const){el<HTMLInputElement>(key).value=String(state[key]);el(out).textContent=state[key]+' m'}
 for(const key of ['inside','reversed'] as const)el<HTMLInputElement>(key).checked=state[key];
 el<HTMLInputElement>('inside').disabled=state.scene==='station';el<HTMLButtonElement>('undo').disabled=!history.length;
 el('description').textContent=state.scene==='station'?'Schematic station entrance. Follow the pedestrian path under the elevated rail.':'Tap the central stretch of the collector to attach the side road. Drag a slider to preview; release to keep. Drag the scene to orbit.';
 render()
}
function apply(next:Trial){if(!valid(next))return;history.push({...state});state=next;update()}
el<HTMLSelectElement>('scene').onchange=e=>apply({...state,scene:(e.target as HTMLSelectElement).value as Trial['scene']});
for(const key of ['radius','station','sidewalk'] as const){
 const input=el<HTMLInputElement>(key);let before:Trial|undefined;
 input.oninput=()=>{before??={...state};state={...state,[key]:input.valueAsNumber};update()};
 input.onchange=()=>{if(before){history.push(before);before=undefined;update()}}
}
for(const key of ['inside','reversed'] as const)el<HTMLInputElement>(key).onchange=e=>apply({...state,[key]:(e.target as HTMLInputElement).checked});
el('undo').onclick=()=>{const prev=history.pop();if(prev){state=prev;update()}};
const key='cityprompt-junction-trials-v1';
el('save').onclick=()=>{try{localStorage.setItem(key,JSON.stringify(state));el('status').textContent='Saved on this device.'}catch{el('status').textContent='Device storage unavailable.'}};
el('open').onclick=()=>{try{const saved=JSON.parse(localStorage.getItem(key)??'null');if(!valid(saved))throw Error();apply(saved);el('status').textContent='Reopened saved trial.'}catch{el('status').textContent='No valid saved trial on this device.'}};
el('export').onclick=async()=>{try{const group=new T.Group();group.rotation.x=-Math.PI/2;group.add(model.clone());const data=await new GLTFExporter().parseAsync(group,{binary:true});const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data as ArrayBuffer]));a.download=state.scene+'-junction.glb';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}catch{el('status').textContent='Export failed. Your trial is still open.'}};
function fit(){const {width,height}=el('view').getBoundingClientRect();const h=Math.max(36,45*height/width);camera.left=-h*width/height;camera.right=-camera.left;camera.top=h;camera.bottom=-h;camera.updateProjectionMatrix();renderer.setSize(width,height,false);render()}
controls.addEventListener('change',render);new ResizeObserver(fit).observe(el('view'));update();fit()

let press:{x:number;y:number}|undefined;
renderer.domElement.addEventListener('pointerdown',e=>{press=e.isPrimary?{x:e.clientX,y:e.clientY}:undefined});
renderer.domElement.addEventListener('pointercancel',()=>{press=undefined});
renderer.domElement.addEventListener('pointerup',e=>{
 const start=press;press=undefined;if(!start||Math.hypot(start.x-e.clientX,start.y-e.clientY)>4)return;
 const box=renderer.domElement.getBoundingClientRect(), ray=new T.Raycaster();
 ray.setFromCamera(new T.Vector2(2*(e.clientX-box.left)/box.width-1,1-2*(e.clientY-box.top)/box.height),camera);
 const hit=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,0,1),-.1),new T.Vector3());
 if(!hit||Math.abs(Math.hypot(hit.x,hit.y+state.radius)-state.radius)>6)return;
 const station=Math.atan2(hit.x,hit.y+state.radius)*state.radius;
 if(Math.abs(station)>15){el('status').textContent='Choose a point within 15 m of the centre of this trial.';return}
 apply({...state,station:Math.round(station)});el('status').textContent='Attachment moved.';
});
