// Narrow reader for our Blender export (see scripts/model3). All paths keep
// the original normalized attributes. No new scene graph or materials are
// constructed during refinement. Classroom copies share these geometries.
import * as T from 'three';
import {MeshoptDecoder} from './vendor/meshoptimizer/decoder.js';

const json=(bytes,start,length)=>JSON.parse(new TextDecoder().decode(bytes.subarray(start,start+length)));

function decode(input,count,stride,mode){
  const out=new Uint8Array(count*stride);
  MeshoptDecoder.decodeGltfBuffer(out,count,stride,input,mode);
  return out;
}

function geometry(vertices,indices,low,offset,count,indexOffset,indexCount,min,max,bounds){
  const stride=low?12:20;
  const start=vertices.byteOffset+offset*stride;
  const pos=new Int16Array(vertices.buffer,start,stride/2*count);
  const normal=low?new Int8Array(vertices.buffer,start,stride*count):pos;
  const uv=low?new Uint8Array(vertices.buffer,start,stride*count):new Uint16Array(vertices.buffer,start,stride/2*count);
  const p=new Int16Array(count*3),n=low?new Int8Array(count*3):new Int16Array(count*3);
  const t=low?new Uint8Array(count*2):new Uint16Array(count*2);
  for(let j=0;j<count;j++){
    const i=j*stride/2,k=low?i*2+6:i+4,z=low?i*2+10:i+8;
    p[3*j]=pos[i];p[3*j+1]=pos[i+1];p[3*j+2]=pos[i+2];
    n[3*j]=normal[k];n[3*j+1]=normal[k+1];n[3*j+2]=normal[k+2];
    t[2*j]=uv[z];t[2*j+1]=uv[z+1];
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(p,3,true));
  g.setAttribute('normal',new T.BufferAttribute(n,3,true));
  g.setAttribute('uv',new T.BufferAttribute(t,2,true));
  g.setIndex(new T.BufferAttribute(indices.subarray(indexOffset,indexOffset+indexCount),1));
  g.boundingBox=bounds||new T.Box3(new T.Vector3(...min).divideScalar(32767),new T.Vector3(...max).divideScalar(32767));
  g.boundingSphere=g.boundingBox.getBoundingSphere(new T.Sphere());
  return g;
}

export async function preview(bytes,nodes){
  await MeshoptDecoder.ready;
  const len=new DataView(bytes.buffer,bytes.byteOffset).getUint32(0,true);
  const {materials,attrs,rows,nv,ni,q,vl,il}=json(bytes,4,len);
  const start=4+len;
  if(vl!==nv*12||!(q===8||q===16))throw Error('预览数据版本不匹配');
  const positions=new Uint8Array(vl);
  for(let c=0;c<12;c++){
    let value=0;
    for(let i=0;i<nv;i++)positions[i*12+c]=value+=bytes[start+c*nv+i];
  }
  const xyz=new Int16Array(positions.buffer);
  for(let j=0;j<xyz.length;j+=6)for(let k=0;k<3;k++){
    xyz[j+k]=Math.max(-32767,Math.min(32767,xyz[j+k]*q));
  }
  const indices=new Uint16Array(decode(bytes.subarray(start+vl,start+vl+il),ni,2,'TRIANGLES').buffer);
  let vo=0,io=0;
  const geometries=attrs.map(([,count,n,...bounds])=>{
    const g=geometry(positions,indices,true,vo,count,io,n,bounds.slice(0,3),bounds.slice(3));
    vo+=count;io+=n;
    return g;
  });
  const surfaces=materials.map(([name,rgb,metalness,roughness,studioMode,blend])=>({
    name,color:new T.Color(...rgb),metalness,roughness,userData:{studioMode},transparent:!!blend
  }));
  const copies=new DataView(bytes.buffer,bytes.byteOffset+start+vl+il);
  let offset=0;
  const meshes=rows.map(([id,k,x,y,z,scale,count,factor])=>{
    const g=geometries[k],material=surfaces[attrs[k][0]];
    const mesh=count>0?new T.InstancedMesh(g,material,count):new T.Mesh(g,material);
    mesh.position.set(x,y,z);mesh.scale.setScalar(scale);
    mesh.userData.owner=nodes[id].id;
    if(count===-1)mesh.quaternion.set(0,1,0,0);
    if(count>0){
      const read=()=>{offset+=2;return copies.getInt16(offset-2,true)*factor;};
      const m=new T.Matrix4();
      for(let i=0;i<count;i++)mesh.setMatrixAt(i,m.makeTranslation(read(),read(),read()));
      mesh.computeBoundingBox();
    }
    return mesh;
  });
  return {geometries,meshes};
}

function updateGeometry(target,next){
  // Dispose only superseded GPU buffers. Every instance, including borrowed
  // classroom geometry, still points to this exact BufferGeometry object.
  target.dispose();
  target.attributes=next.attributes;target.index=next.index;
  target.boundingBox=next.boundingBox;target.boundingSphere=next.boundingSphere;
}

export async function refineSelection(bytes,group,slice){
  await MeshoptDecoder.ready;
  const len=new DataView(bytes.buffer,bytes.byteOffset).getUint32(0,true);
  const {pack,layout,nv,ni,vl,stride}=json(bytes,4,len);
  if(pack!==slice.pack||layout.length!==slice.indices.length||
    layout.some(([k],i)=>k!==slice.indices[i]))throw Error('局部模型版本不匹配');
  const start=4+len;
  const vertices=decode(bytes.subarray(start,start+vl),nv,20,'ATTRIBUTES');
  const index=decode(bytes.subarray(start+vl),ni,stride,'TRIANGLES');
  const indices=stride===4?new Uint32Array(index.buffer):new Uint16Array(index.buffer);
  let vo=0,io=0;
  for(const [k,count,n] of layout){
    const target=group.geometries[k];
    updateGeometry(target,geometry(vertices,indices,false,vo,count,io,n,null,null,target.boundingBox));
    vo+=count;io+=n;
  }
}

export async function refine(bytes,group){
  await MeshoptDecoder.ready;
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(view.getUint32(0,true)!==0x46546c67||view.getUint32(8,true)!==bytes.byteLength)throw Error('模型文件不完整');
  const len=view.getUint32(12,true),bin=20+len+8;
  const g=json(bytes,20,len);
  if(g.nodes.length!==group.meshes.length||g.meshes.length!==group.geometries.length||
    g.nodes.some((node,i)=>node.extras.owner!==group.meshes[i].userData.owner||
      group.meshes[i].geometry!==group.geometries[node.mesh]))throw Error('模型版本不匹配');
  const [vertices,rawIndex]=g.bufferViews.slice(0,2).map(v=>{
    const {byteOffset,byteLength,count,byteStride,mode}=v.extensions.EXT_meshopt_compression;
    return decode(bytes.subarray(bin+byteOffset,bin+byteOffset+byteLength),count,byteStride,mode);
  });
  const width=g.bufferViews[1].extensions.EXT_meshopt_compression.byteStride;
  const indices=width===4?new Uint32Array(rawIndex.buffer):new Uint16Array(rawIndex.buffer);
  const geometries=g.meshes.map(mesh=>{
    const prim=mesh.primitives[0];
    const a=g.accessors[prim.attributes.POSITION],b=g.accessors[prim.indices];
    return geometry(vertices,indices,false,a.byteOffset/20,a.count,b.byteOffset/width,b.count,a.min,a.max);
  });
  const copies=g.nodes.map((node,i)=>{
    const attr=node.extensions?.EXT_mesh_gpu_instancing?.attributes.TRANSLATION;
    if(attr==null)return;
    const accessor=g.accessors[attr];
    if(accessor.count!==group.meshes[i].count)throw Error('阵列数量不一致');
    const offset=bin+g.bufferViews[accessor.bufferView].byteOffset+(accessor.byteOffset||0);
    return new Float32Array(bytes.buffer,bytes.byteOffset+offset,3*accessor.count);
  });
  geometries.forEach((geometry,k)=>updateGeometry(group.geometries[k],geometry));
  const matrix=new T.Matrix4();
  copies.forEach((xyz,k)=>{
    if(!xyz)return;
    const mesh=group.meshes[k];
    for(let j=0;j<mesh.count;j++)mesh.setMatrixAt(j,matrix.makeTranslation(xyz[j*3],xyz[j*3+1],xyz[j*3+2]));
    mesh.instanceMatrix.needsUpdate=true;mesh.boundingSphere=null;mesh.computeBoundingBox();
  });
}
