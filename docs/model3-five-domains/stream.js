// Each versioned packet is immutable. Preload, direct visits and subsequent
// navigation consume the same response, including on the local offline server.
import {readCatalogue} from './catalogue.mjs';
const inflight=new Map();
const url=file=>window.modelFiles[file];

async function readCompressed(path,priority,retry){
  const controller=new AbortController();
  let timer;
  const touch=()=>{
    clearTimeout(timer);
    timer=setTimeout(()=>controller.abort(),24000);
  };
  try{
    touch();
    const response=await fetch(path,{
      cache:retry?'reload':'force-cache',priority,signal:controller.signal
    });
    if(!response.ok)throw Error('资源读取失败 ('+response.status+')');
    if(response.body&&typeof DecompressionStream==='function'){
      let body=response.body;
      if(typeof TransformStream==='function'){
        // Time out silence, never a large file that is still making progress.
        body=body.pipeThrough(new TransformStream({transform(b,out){touch();out.enqueue(b);}}));
      }else clearTimeout(timer);
      const raw=body.pipeThrough(new DecompressionStream('gzip'));
      return new Uint8Array(await new Response(raw).arrayBuffer());
    }
    clearTimeout(timer);
    const {gunzipSync}=await import('./vendor/fflate/browser.js');
    return gunzipSync(new Uint8Array(await response.arrayBuffer()));
  }finally{clearTimeout(timer);}
}

export async function inflate(file,priority='high'){
  const path=url(file);
  if(!path)throw Error('找不到资源 '+file);
  try{return await readCompressed(path,priority,false);}
  catch(error){
    if(!navigator.onLine)throw error;
    return readCompressed(path,priority,true);
  }
}

export function packet(name){
  if(!inflight.has(name)){
    const work=inflate(name).then(bytes=>{
      const length=new DataView(bytes.buffer,bytes.byteOffset).getUint32(0,true);
      const fields=JSON.parse(new TextDecoder().decode(bytes.subarray(4,4+length)));
      let start=4+length;
      const table=new Map();
      for(const [label,count] of fields){
        table.set(label,bytes.subarray(start,start+count));
        start+=count;
      }
      if(start!==bytes.length)throw Error('资源数据不完整');
      return table;
    }).catch(error=>{inflight.delete(name);throw error;});
    inflight.set(name,work);
  }
  return inflight.get(name);
}

export async function catalogue(){
  const bytes=await packet('catalogue');
  const data=readCatalogue(JSON.parse(new TextDecoder().decode(bytes.get('catalogue'))));
  const light=bytes.get('light');
  const lut=bytes.get('lut').slice();
  // The build stores channel deltas. Restore the exact Blender colour lookup table.
  for(let i=3;i<lut.length;i++)lut[i]+=lut[i-3];
  const source=URL.createObjectURL(new Blob([light],{type:'image/png'}));
  const atlas=new Image();
  try{
    atlas.src=source;
    await atlas.decode();
  }finally{URL.revokeObjectURL(source);}
  return {...data,atlas,lut};
}
