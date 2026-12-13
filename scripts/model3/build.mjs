// Build the static GitHub Pages deployment from the editable source files.
import {build} from 'esbuild';
import {deepStrictEqual} from 'node:assert';
import {readCatalogue} from '../../docs/model3-five-domains/catalogue.mjs';
import {slices} from './detail.mjs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const here=fileURLToPath(new URL('./',import.meta.url));
const web=join(here,'../../docs/model3-five-domains');
const read=path=>readFileSync(join(web,path));
const write=(path,bytes)=>writeFileSync(join(web,path),bytes);
const json=path=>JSON.parse(read('assets/'+path+'.json'));
const studio=json('studio/manifest'),model=json('assembly');
const files={};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex').slice(0,12);
function version(name,path){
  files[name]='./'+path+'?v='+hash(read(path));
}
function packet(key,values){
  const spec=Buffer.from(JSON.stringify(Object.entries(values).map(([name,b])=>[name,b.length])));
  const n=Buffer.alloc(4);n.writeUInt32LE(spec.length);
  const compressed=gzipSync(Buffer.concat([n,spec,...Object.values(values)]),{level:9});
  const path='assets/start-v2/'+key+'.gzbin';
  write(path,compressed);version(key,path);
  console.log(key,compressed.length);
}
// Use distinct URLs for incompatible encodings. A cached page can continue
// reading its own decoder and old preview files throughout a Pages deployment.
mkdirSync(join(web,'assets/quick'),{recursive:true});
mkdirSync(join(web,'assets/start-v2'),{recursive:true});
for(const name of ['display0','display1'])version(name,'assets/studio/'+name+'.webp');
for(const name of ['hero','hero-sm','portrait'])version('media/'+name,'media/'+name+'.webp');
for(const id of model.domainOrder)version('domain/'+id,'media/domain-'+id+'.webp');
const groups={road:['coach','rims','chassis','pcb'],systems:[],circuits:['compute-board','media-board','package-a','package-b']};
studio.streams={};
for(const key of Object.keys(studio.packs)){
  if(!groups.road.includes(key)&&!groups.circuits.includes(key))groups.systems.push(key);
  version(key,'assets/studio/'+key+'.glb.gzbin');
}
for(const [group,keys] of Object.entries(groups)){
  const values={};
  for(const name of keys){
    values[name]=gunzipSync(readFileSync(join(here,'.cache',name+'.gzbin')));
    studio.streams[name]=group;
  }
  packet(group,values);
}
studio.slices=await slices(model,read,write,version);
const lut=read('assets/studio/agx.rgb');
for(let i=lut.length-1;i>=3;i--)lut[i]-=lut[i-3];
function compact(source){
  const {model:{nodes,...metadata},studio,core,notes}=source;
  const byId=new Map(nodes.map((n,i)=>[n.id,i]));
  const index=id=>byId.get(id);
  const columns={},nulls=[];
  for(const key of new Set(nodes.flatMap(Object.keys))){
    columns[key]=nodes.map((n,i)=>{
      if(key==='parent')return n.parent===null?-1:index(n.parent);
      if(key==='children')return n.children.map(index);
      if(n[key]===null)nulls.push([i,key]);
      return n[key];
    });
  }
  const map={...studio,anchors:nodes.map(n=>studio.anchors[n.id]),deck:studio.deck.map(index),
    packs:Object.fromEntries(Object.entries(studio.packs).map(([k,ids])=>[k,ids.map(index)]))};
  const bytes=Buffer.from(JSON.stringify({model:metadata,studio:map,columns,nulls,core,notes}));
  // Match the uncompressed JSON representation (including JSON's -0 to 0 conversion).
  deepStrictEqual(readCatalogue(JSON.parse(bytes)),JSON.parse(JSON.stringify(source)));
  return bytes;
}
packet('catalogue',{
  catalogue:compact({model,studio,core:json('adas'),notes:json('lessons')}),
  lut,light:read('assets/studio/lighting.png')
});
const opts={bundle:true,write:false,minify:true,target:'es2022',charset:'utf8',absWorkingDir:web,legalComments:'inline'};
const compiled=async o=>(await build({...opts,...o})).outputFiles[0].text.trim();
const engine=(await compiled({entryPoints:['app.js'],format:'esm',external:['./vendor/fflate/browser.js'],
  plugins:[{name:'three-local',setup(b){
    b.onResolve({filter:/^three(\/|$)/},({path})=>({path:join(web,'vendor/three',path==='three'?'three.module.js':path.slice(6))}));
  }}]})).replace(/[ \t]+$/gm,'');
write('vehicle-v2.min.js',engine+'\n');version('engine','vehicle-v2.min.js');
// Send navigation and the usable first view before the detailed instrument
// styles. Keep all three in the same HTML response on single-page hosts.
const styles=sheets=>compiled({stdin:{contents:sheets.map(k=>'@import "./'+k+'.css";').join('\n'),loader:'css',resolveDir:web}});
const css=await styles(['style','navigation','first-view']);
const landing=await styles(['landing']);
const controls=await styles(['adas-classroom','adas-lab','console','cockpit']);
const nodes=new Map(model.nodes.map(n=>[n.id,n]));
function roots(keys){
  const names=new Set();
  for(const k of keys)for(const id of studio.packs[k]){
    for(let item=nodes.get(id);item;item=nodes.get(item.parent))names.add(item.id.split('/')[0]);
  }
  return names;
}
const road=roots(groups.road),systems=roots(groups.systems);
const mechanical=[...systems].filter(id=>!road.has(id));
const electronic=[...roots(groups.circuits)].filter(id=>{
  for(let item=nodes.get(id);item;item=nodes.get(item.parent))if(item.id==='computer')return true;
  return false;
});
const early=await compiled({entryPoints:['early.js'],format:'iife',define:{__FILES__:JSON.stringify(files),
  __MECHANICAL__:JSON.stringify(mechanical),__SYSTEMS__:JSON.stringify([...systems]),__ELECTRONIC__:JSON.stringify(electronic)}});
const domains=model.domainOrder.map(k=>{
  const d=nodes.get(k);
  return [k,d.label,d.children.map(id=>[id,nodes.get(id).label])];
});
const courses={'cutin-case':{title:'弯道切入与跟车减速',core:true},
  overview:{title:'博世五大功能域',core:false}};
for(const core of [false,true])for(const {id,title} of json(core?'adas':'lessons').lessons){
  courses[id]={title,core};
}
const portal=await compiled({entryPoints:['portal.js'],format:'iife',external:['./focus.js'],
  define:{__COURSES__:JSON.stringify(courses),__DOMAINS__:JSON.stringify(domains),
    __THUMBNAILS__:JSON.stringify(Object.fromEntries(['hero','portrait'].map(name=>
      [name,'data:image/webp;base64,'+read('media/'+name+'-tile.webp').toString('base64')])) )}});
let html=readFileSync(join(here,'template.html'),'utf8');
for(const [key,value] of Object.entries({EARLY:early,SHEET:css,PORTAL:portal,LANDING:landing,CONTROLS:controls})){
  if(value.toLowerCase().includes('</script'))throw Error('unsafe closing tag '+key);
  html=html.replace('/* '+key+' */',()=>value);
}
const worker=readFileSync(join(here,'worker.js'),'utf8');
const release=hash(html+worker);
write('index.html',html.replace('__RELEASE__',release));
write('model-cache.js',worker.replaceAll('__RELEASE__',JSON.stringify(release))
  .replace('__FILES__',JSON.stringify(Object.values(files))));
console.log('compressed HTML',gzipSync(html).length,'runtime',gzipSync(engine).length);
