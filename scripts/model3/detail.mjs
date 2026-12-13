// Exact subsets for views that use only part of a GLB. Never resample
// geometry here. A changed selection can always use the complete original.
import {MeshoptEncoder as enc,MeshoptDecoder as dec} from 'meshoptimizer';
import {gunzipSync,gzipSync} from 'node:zlib';
const wheels=['brFL','brFR','brRL','brRR'];
const cuts={
  chassis:{brakes:wheels,'front-steer':[...wheels,'epas','rack','x193'],'brake-control':[...wheels,'hcu','speedFL','pedals']},
  battery:{'cell-case':['pack']},
  rear:{'rear-inverter':['rearinv']},
  equipment:{'supply':['vcfront','lvbat']},
  thermal:{'coolant':['pump1','octo','radiator','coolcpu']},
  computer:{'camera-port':['ap_video']}
};

export async function slices(model,read,write,version){
  await Promise.all([enc.ready,dec.ready]);
  const nodes=new Map(model.nodes.map(n=>[n.id,n]));
  const parent=(id,roots)=>{
    let n=nodes.get(id);
    for(;n;n=nodes.get(n.parent))if(roots.includes(n.id))return true;
    return false;
  };
  const size=id=>{
    const {half}=nodes.get(id);
    return Math.max(...half)*half.reduce((sum,x)=>sum+x,0);
  };
  const output={};
  for(const [pack,sections] of Object.entries(cuts)){
    const full=read('assets/studio/'+pack+'.glb.gzbin');
    const raw=gunzipSync(full),end=20+raw.readUInt32LE(12);
    const g=JSON.parse(raw.toString('utf8',20,end));
    if(g.nodes.some((n,i)=>n.extensions||n.mesh!==i))throw Error('Expected flat one-to-one geometry in '+pack);
    const [v,i]=g.bufferViews.slice(0,2).map(view=>{
      const x=view.extensions.EXT_meshopt_compression,b=Buffer.alloc(x.count*x.byteStride);
      dec.decodeGltfBuffer(b,x.count,x.byteStride,raw.subarray(end+8+x.byteOffset,end+8+x.byteOffset+x.byteLength),x.mode);
      return b;
    });
    const stride=g.bufferViews[1].extensions.EXT_meshopt_compression.byteStride;
    for(const [key,roots] of Object.entries(sections)){
      let selected=g.nodes.filter(n=>parent(n.extras.owner,roots));
      if(pack==='battery')selected=selected.sort((a,b)=>size(b.extras.owner)-size(a.extras.owner)).slice(0,12);
      const indices=selected.map(n=>n.mesh).sort((a,b)=>a-b);
      if(!indices.length)throw Error('Missing section '+key);
      const vertex=[],index=[],layout=[];
      for(const k of indices){
        const primitive=g.meshes[k].primitives[0];
        const pos=g.accessors[primitive.attributes.POSITION],tri=g.accessors[primitive.indices];
        vertex.push(v.subarray(pos.byteOffset,pos.byteOffset+20*pos.count));
        index.push(i.subarray(tri.byteOffset,tri.byteOffset+stride*tri.count));
        layout.push([k,pos.count,tri.count]);
      }
      const vb=Buffer.concat(vertex),ib=Buffer.concat(index);
      const positions=enc.encodeGltfBuffer(vb,vb.length/20,20,'ATTRIBUTES');
      const triangles=enc.encodeGltfBuffer(ib,ib.length/stride,stride,'TRIANGLES');
      for(const [src,coded,width,mode] of [[vb,positions,20,'ATTRIBUTES'],[ib,triangles,stride,'TRIANGLES']]){
        const check=Buffer.alloc(src.length);
        dec.decodeGltfBuffer(check,src.length/width,width,coded,mode);
        if(Buffer.compare(src,check))throw Error('Detail bytes changed: '+key+' '+mode);
      }
      const header=Buffer.from(JSON.stringify({pack,layout,nv:vb.length/20,ni:ib.length/stride,vl:positions.length,stride}));
      const n=Buffer.alloc(4);n.writeUInt32LE(header.length);
      const bytes=gzipSync(Buffer.concat([n,header,positions,triangles]),{level:9});
      const path='assets/quick/'+key+'.gzbin';
      output[key]={pack,indices,count:bytes.length};
      write(path,bytes);version(key,path);
      console.log(key,indices.length,bytes.length,'of',full.length);
    }
  }
  return output;
}
