// Generate low-latency display meshes from the *published* Blender exports.
// One proxy per original mesh. Mesh order, material, pose and engineering ID
// stay identical so a refinement can update geometry without replacing actors.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {MeshoptSimplifier as opt,MeshoptEncoder as enc,MeshoptDecoder as dec} from 'meshoptimizer';
const dir=fileURLToPath(new URL('../../docs/model3-five-domains/assets/',import.meta.url));
const src=dir+'studio/',dest=fileURLToPath(new URL('./.cache/',import.meta.url));
const parts=JSON.parse(readFileSync(dir+'assembly.json')).nodes;
const byId=new Map(parts.map((n,i)=>[n.id,i]));
const keys=Object.keys(JSON.parse(readFileSync(src+'manifest.json')).packs);
const select=process.argv.slice(2);
mkdirSync(dest,{recursive:true});
await Promise.all([enc.ready,dec.ready,opt.ready]);

function unpack(key){
  const bytes=gunzipSync(readFileSync(src+key+'.glb.gzbin'));
  const end=20+bytes.readUInt32LE(12);
  const gltf=JSON.parse(bytes.toString('utf8',20,end));
  const bin=bytes.subarray(end+8);
  const [v,i]=gltf.bufferViews.slice(0,2).map(view=>{
    const x=view.extensions.EXT_meshopt_compression;
    const out=new Uint8Array(x.count*x.byteStride);
    dec.decodeGltfBuffer(out,x.count,x.byteStride,bin.subarray(x.byteOffset,x.byteOffset+x.byteLength),x.mode);
    return out;
  });
  return {gltf,bin,v,i};
}

function simplify(key,node,mode,v,indices,name){
  const n=v.length/10,faces=indices.length/3;
  const positions=new Float32Array(3*n),normals=new Float32Array(3*n);
  for(let i=0;i<n;i++)for(let j=0;j<3;j++){
    positions[i*3+j]=v[i*10+j]/32767;
    normals[i*3+j]=v[i*10+4+j]/32767;
  }
  const size=node.scale[0];
  const body=key==='coach',paint=body&&mode===1,glass=body&&mode>=2&&mode<=6;
  const hood=node.extras.owner.startsWith('closurehood/');
  const trim=body&&mode===9;
  const wheel=key==='rims'&&!name.includes('凸字');
  const light=body&&(mode===7||mode===8||mode===5);
  const micro=!!node.extensions;
  const limit=hood?1300:wheel?(mode===11?1560:365):light?185:trim?Math.max(65,365*size):
    paint?Math.max(96,1430*Math.sqrt(size)):glass?Math.max(50,310*size):
    body?Math.max(16,156*size):key==='rims'?180:
    key==='harness'?480:micro?14:key==='pcb'?100:key==='chassis'?48:60;
  const ratio=hood?.27:wheel?.16:light?.44:trim?.105:paint?.185:glass?.15:body?.067:key==='rims'?.045:micro?.025:.042;
  const goal=Math.min(faces,Math.max(12,Math.floor(Math.min(limit,ratio*faces))));
  if(goal>=faces)return indices;
  const flags=['Permissive','Prune'];
  let out;
  const careful=paint||glass||wheel||hood||light||trim;
  if(careful){
    [out]=opt.simplifyWithAttributes(indices,positions,3,normals,3,[.026,.026,.026],null,goal*3,hood?.0025:wheel?.017:.014,flags);
  }else{
    [out]=opt.simplify(indices,positions,3,goal*3,body?.038:.12,flags);
  }
  if(!out.length)return indices;
  if(out.length>Math.max(156,goal*6)&&!careful){
    const [reduced]=opt.simplifySloppy(indices,positions,3,null,goal*6,.09);
    if(reduced.length>goal&&reduced.length<out.length)out=reduced;
  }
  return out;
}
for(const key of keys){
  if(select.length&&!select.includes(key))continue;
  const {gltf:g,bin,v,i}=unpack(key);
  const materials=g.materials.map(m=>{
    const p=m.pbrMetallicRoughness;
    return [m.name,p.baseColorFactor.slice(0,3),p.metallicFactor,p.roughnessFactor,m.extras.studioMode,m.alphaMode==='BLEND'?1:0];
  });
  const verts=[],faces=[],attrs=[],copies=[];
  const q=key==='coach'?8:16;
  let nv=0,ni=0;
  const first=new Map();
  g.nodes.forEach(n=>{if(!first.has(n.mesh))first.set(n.mesh,n);});
  for(const [k,mesh] of g.meshes.entries()){
    const prim=mesh.primitives[0];
    const a=g.accessors[prim.attributes.POSITION],b=g.accessors[prim.indices];
    const raw=new Int16Array(v.buffer,a.byteOffset,a.count*10);
    const idx=b.componentType===5125?new Uint32Array(i.buffer,b.byteOffset,b.count).slice():
      new Uint32Array(new Uint16Array(i.buffer,b.byteOffset,b.count));
    const mode=materials[prim.material][4];
    const tri=simplify(key,first.get(k),mode,raw,idx,materials[prim.material][0]);
    const [mapping,next]=enc.reorderMesh(tri,true,true);
    if(!next||next>65535||!tri.length||tri.length%3)throw Error('invalid LOD '+key+' '+k);
    // 12 byte stride. Use the same normalized coordinate system as the 20 byte production mesh.
    const buf=Buffer.alloc(12*next);
    for(let j=0;j<mapping.length;j++){
      const offset=mapping[j]*12;if(offset>=buf.length)continue;
      for(let u=0;u<3;u++){
        const p=raw[j*10+u];
        buf.writeInt16LE(Math.round(p/q),offset+u*2);
        buf.writeInt8(Math.round(raw[j*10+4+u]*127/32767),offset+6+u);
      }
      // During preview only the two touch screens sample UVs. Full GLBs
      // always restore every original texture coordinate.
      if(/display[01]$/.test(materials[prim.material][0]))for(let u=0;u<2;u++)buf[offset+10+u]=Math.round((raw[j*10+8+u]&65535)/257);
    }
    attrs.push([prim.material,next,tri.length,...a.min,...a.max]);
    verts.push(buf);faces.push(Buffer.from(new Uint16Array(tri).buffer));
    nv+=next;ni+=tri.length;
  }
  const rows=g.nodes.map(n=>{
    const id=byId.get(n.extras.owner);
    if(id==null)throw Error('unrecognized part '+n.extras.owner);
    const row=[id,n.mesh,...n.translation,n.scale[0]];
    if(n.rotation?.[1])row.push(-1);
    if(n.extensions){
      const acc=g.accessors[n.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION];
      const view=g.bufferViews[acc.bufferView];
      const data=bin.subarray(view.byteOffset,view.byteOffset+view.byteLength);
      const src=new Float32Array(data.buffer,data.byteOffset,data.length/4);
      const scale=Math.max(...src.map(Math.abs))/32766||1;
      const xyz=Int16Array.from(src,x=>Math.round(x/scale));
      copies.push(Buffer.from(xyz.buffer));
      row.push(acc.count,scale);
    }
    return row;
  });
  // Delta code independent byte planes. Smooth normals and zero texture
  // channels now compress together, without discarding any position bits.
  const raw=Buffer.concat(verts),vb=Buffer.alloc(nv*12);
  for(let c=0;c<12;c++)for(let i=0;i<nv;i++){
    const j=i*12+c;
    vb[c*nv+i]=raw[j]-(i?raw[j-12]:0);
  }
  const ib=enc.encodeGltfBuffer(Buffer.concat(faces),ni,2,'TRIANGLES');
  const json=Buffer.from(JSON.stringify({materials,attrs,rows,nv,ni,q,vl:vb.length,il:ib.length}));
  const size=Buffer.alloc(4);size.writeUInt32LE(json.length);
  const pkg=gzipSync(Buffer.concat([size,json,vb,ib,...copies]),{level:9});
  writeFileSync(dest+key+'.gzbin',pkg);
  console.log(key,g.nodes.length,ni/3,'triangles',nv,'vertices',pkg.length,'bytes');
}
