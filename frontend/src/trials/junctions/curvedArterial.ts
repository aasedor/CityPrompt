// Map the trial to a constant-radius host, preserving its centreline station.
import * as T from 'three';
const radius = 180;
export function fromCurve(x:number,y:number,station:number):[number,number] {
  return [projectStation(x,y)-station,radius-Math.hypot(x,radius-y)];
}

export function projectStation(x:number, y:number) {
  return radius * Math.atan2(x, radius-y);
}
export function onCurve(x:number, y:number, station:number):[number,number] {
  const theta = (station+x)/radius;
  return [(radius-y)*Math.sin(theta),radius-(radius-y)*Math.cos(theta)];
}

// Subdivide long triangles before mapping so straight ribbons acquire a
// continuous bend, including long markings and the interior of the crossing.
export function curveSurface(mesh:T.Mesh, station:number) {
  const old=mesh.geometry as T.BufferGeometry;
  const positions=old.getAttribute('position'), indices=old.index;
  const values:number[]=[];
  const vertex=(i:number)=>new T.Vector3().fromBufferAttribute(positions,indices?indices.getX(i):i);
  function triangle(a:T.Vector3,b:T.Vector3,c:T.Vector3) {
    const edges=[[a,b,c],[b,c,a],[c,a,b]].sort((p,q)=>Math.abs(q[0].x-q[1].x)-Math.abs(p[0].x-p[1].x));
    const [p,q,r]=edges[0];
    if(Math.abs(p.x-q.x)>3){
      const mid=p.clone().lerp(q,.5);triangle(p,mid,r);triangle(mid,q,r);return;
    }
    for(const v of [a,b,c])values.push(...onCurve(v.x,v.y,station),v.z);
  }
  for(let i=0;i<(indices?.count??positions.count);i+=3)triangle(vertex(i),vertex(i+1),vertex(i+2));
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(values,3));
  geometry.computeVertexNormals(); mesh.geometry=geometry; old.dispose();
}

export function curveInstances(group:T.Group, station:number){
  const matrix=new T.Matrix4(), turn=new T.Matrix4();
  group.traverse(obj=>{
    if(!(obj instanceof T.InstancedMesh))return;
    for(let i=0;i<obj.count;i++){
      obj.getMatrixAt(i,matrix);
      // Preserve the module's authored dimensions and orientation relative to
      // its street. Each submesh shares the placement pivot recorded at build.
      const anchor=obj.userData.placementAnchors[i] as [number,number];
      const [x,y]=onCurve(...anchor,station);
      turn.makeTranslation(x,y,0).multiply(new T.Matrix4().makeRotationZ((station+anchor[0])/radius))
        .multiply(new T.Matrix4().makeTranslation(-anchor[0],-anchor[1],0));
      obj.setMatrixAt(i,matrix.premultiply(turn));
    }
    obj.instanceMatrix.needsUpdate=true;obj.computeBoundingBox();obj.computeBoundingSphere();
  });
}
