import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from './vendor/meshoptimizer/decoder.js';
import {finishVertex,finishFragment,backdropVertex,backdropFragment} from './studio-light.js';
import {films} from './film-lessons.js';

const dir='assets/studio/';
const micro=new Set(['compute-board','media-board','package-a','package-b']);
export const skateboard=['wheels','susp','rackassy','brFL','brFR','brRL','brRR','drives','pack','hvcables','carrierharness','coolfront','coolrear'];
export const plate='housing/p-967e0c9c8b368c00';
export const deckCameras={
  chassis:[[5.4,5.72,7.5],[0,.35,0],72],
  axle:[[3.55,2.63,2.19],[1.3,.465,0],64],
  ports:[[.93,1.024,.744],[1.372,.505,.105],66]
};
// Presentation offsets for the ten top-level HW4 assemblies, in the plane of the table.
const computerLayout={
  housing:[.37,.10], apboard:[-.37,.10], mcu:[0,.10], connectivity:[.36,-.19],
  computer_if:[-.34,-.24], pcclips:[.01,-.24], pcloom:[-.40,.42],
  pchosefix:[.37,-.30], pcbodyfix:[.025,.422], pcground:[.34,.40]
};
const slot=value=>({value});
const vec=xyz=>new T.Vector3(...xyz);

async function get(path){
  const r=await fetch(dir+path);
  if(!r.ok)throw new Error('无法读取 '+path+' ('+r.status+')');
  return r;
}
async function glb(key){
  const response=await get(key+'.glb.gzbin');
  if(response.body&&typeof DecompressionStream==='function')
    return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const {gunzipSync}=await import('./vendor/fflate/browser.js');
  const bytes=gunzipSync(new Uint8Array(await response.arrayBuffer()));
  return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
}
async function gradeTable(){
  const rgb=new Uint8Array(await (await get('agx.rgb')).arrayBuffer());
  if(rgb.length!==32**3*3)throw new Error('色彩表不完整');
  const rgba=new Uint8Array(32**3*4);
  for(let i=0,j=0;i<rgb.length;i+=3,j+=4){
    rgba[j]=rgb[i];rgba[j+1]=rgb[i+1];rgba[j+2]=rgb[i+2];rgba[j+3]=255;
  }
  const t=new T.Data3DTexture(rgba,32,32,32);
  t.minFilter=t.magFilter=T.LinearFilter;t.unpackAlignment=1;t.needsUpdate=true;
  return t;
}
export async function openStudio(){
  const textures=new T.TextureLoader();
  const [data,atlas,curve]=await Promise.all([
    get('manifest.json').then(r=>r.json()),textures.loadAsync(dir+'lighting.png'),gradeTable()
  ]);
  atlas.flipY=false;atlas.colorSpace=T.NoColorSpace;
  atlas.generateMipmaps=false;atlas.minFilter=T.LinearFilter;
  return {data,atlas,curve};
}

// Each dynamic vehicle gets its own transform and brake state. All paint variants
// reference the same light cards, textures, colour transform and geometry buffers.
export function finishVariant(source,changes={},opacity=1){
  const uniforms={...source.uniforms,...changes,visibility:slot(opacity)};
  const transparent=source.transparent||opacity<1;
  const m=new T.ShaderMaterial({
    name:source.name,uniforms,vertexShader:finishVertex,fragmentShader:finishFragment,
    side:T.DoubleSide,transparent,depthWrite:!transparent,toneMapped:false
  });
  m.userData.studioMode=uniforms.mode.value;
  m.forceSinglePass=true;
  return m;
}

export class Studio{
  constructor(view,{data,atlas,curve}){
    this.view=view;this.data=data;this.pending=new Map();this.loaded=new Set();
    this.deck=new Set(data.deck);this.packs=Object.keys(data.packs);this.materials=new Map();this.screens=new Map();
    this.loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    this.uniforms={atlas:slot(atlas),curve:slot(curve),cards:slot(new Float32Array(data.cards.flat())),
      vehicle:slot(new T.Matrix4()),brake:slot(0),expose:slot(0),macro:slot(0),amber:slot(0),context:slot(0),xray:slot(0),
      signalTint:slot(new T.Color(0xff7839)),signalLevel:slot(0)};
    this.background=new T.ShaderMaterial({
      vertexShader:backdropVertex,fragmentShader:backdropFragment,
      uniforms:{atlas:slot(atlas),curve:slot(curve),fullCar:slot(1),chassis:slot(0),plates:slot(0)},
      depthWrite:false,depthTest:false,toneMapped:false
    });
    const cove=new T.Mesh(new T.PlaneGeometry(2,2),this.background);
    cove.frustumCulled=false;cove.renderOrder=-100;view.scene.add(cove);

    // One stable object per engineering ID, even when only one subsystem is resident.
    for(const [id,node] of view.records){
      const ob=new T.Group(),rest=vec(data.anchors[id]);
      if(node.parent)rest.sub(vec(data.anchors[node.parent]));
      ob.name=node.label;ob.userData.seId=id;ob.position.copy(rest);
      const offset=vec(node.offset);
      if(node.parent==='computer'&&computerLayout[id]){
        const [x,y]=computerLayout[id];
        offset.set(0,y,-x).sub(rest);
      }
      if(/^ape-soc-[ab]$/.test(node.parent)){
        const layer=view.records.get(node.parent).children.indexOf(id);
        offset.set([.0051,.0157,.02745,.0405,.046][layer],0,0);
      }
      view.items.set(id,{ob,rest,offset});
    }
    for(const [id,node] of view.records){
      const ob=view.items.get(id).ob;
      if(node.parent)view.items.get(node.parent).ob.add(ob);
      else{view.root=ob;view.scene.add(ob);}
    }
    view.root.updateMatrixWorld(true);
  }
  material(source){
    if(this.materials.has(source.name))return this.materials.get(source.name);
    const screen=source.name.match(/display[01]$/)?.[0];
    if(screen&&!this.screens.has(screen)){
      const t=new T.TextureLoader().load(dir+screen+'.webp',()=>{this.view.dirty=true;});
      t.flipY=false;t.colorSpace=T.SRGBColorSpace;this.screens.set(screen,t);
    }
    const m=finishVariant(source,{
      ...this.uniforms,mode:slot(source.userData.studioMode||0),
      baseColor:slot(source.color.clone()),metallic:slot(source.metalness),roughness:slot(source.roughness),
      screenFace:slot(screen?1:0),screenMap:slot(this.screens.get(screen)||this.uniforms.atlas.value)
    });
    this.materials.set(source.name,m);return m;
  }
  needed(next){
    const {view,data}=this;
    const under=(id,root)=>view.descendant(id,root);
    const matches=(name,roots)=>data.packs[name].some(id=>roots.some(root=>under(id,root)));
    if(next.kind==='film'){
      const {labels,paths}=films[next.course];
      const ids=[...new Set([...labels,...paths.flatMap(p=>[p.ids[0],p.ids.at(-1)])])];
      return this.packs.filter(name=>!micro.has(name)&&
        (['coach','rims','chassis'].includes(name)||matches(name,ids)));
    }
    if(next.kind==='lesson')return this.packs.filter(name=>!micro.has(name));
    if(next.id===view.catalog.root&&!next.fraction){
      if(next.shot in deckCameras)return this.packs.filter(name=>data.packs[name].some(id=>this.deck.has(id)));
      return ['coach','rims','chassis'];
    }
    const detailed=under(next.id,'computer');
    return this.packs.filter(name=>(detailed||!micro.has(name))&&matches(name,[next.id]));
  }
  ensure(next){
    const keys=this.needed(next).filter(name=>!this.loaded.has(name));
    if(!keys.length)return;
    return Promise.all(keys.map(name=>{
      if(!this.pending.has(name)){
        const task=this.loadPack(name).then(()=>this.loaded.add(name)).finally(()=>this.pending.delete(name));
        this.pending.set(name,task);
      }
      return this.pending.get(name);
    }));
  }
  async loadPack(name){
    const bytes=await glb(name);
    const {scene}=await this.loader.parseAsync(bytes,dir);
    const {view}=this,meshes=[],owners=new Set();
    scene.traverse(mesh=>{
      if(!mesh.isMesh)return;
      const id=mesh.userData.owner;
      if(!view.items.has(id))throw new Error('未找到零件 '+id+' ('+name+')');
      owners.add(id);meshes.push(mesh);
    });
    for(const id of this.data.packs[name])if(!owners.has(id))throw new Error('缺少零件 '+id);
    for(const mesh of meshes){
      const id=mesh.userData.owner,m=this.material(mesh.material);
      const exterior=name==='coach'||name==='rims'||(name==='chassis'&&['brFL','brFR','brRL','brRR'].some(br=>view.descendant(id,br)));
      Object.assign(mesh.userData,{pickId:id,baseMaterial:m,exterior,pack:name,micro:micro.has(name)});
      mesh.material=m;mesh.visible=false;
      mesh.position.sub(vec(this.data.anchors[id]));
      if(mesh.isInstancedMesh)mesh.computeBoundingBox();
      if(!view.leafMeshes.has(id))view.leafMeshes.set(id,[]);
      view.leafMeshes.get(id).push(mesh);
      view.items.get(id).ob.add(mesh);
    }
    view.dirty=true;
  }
  setScope(spec){
    const full=spec.overview&&!spec.highlight;
    this.background.uniforms.fullCar.value=full?Math.max(0,1-4*spec.fraction):0;
    const lower=spec.shot in deckCameras;
    this.background.uniforms.plates.value=spec.shot==='twin'?1:0;
    this.uniforms.macro.value=spec.explode&&this.view.descendant(spec.explode,'computer')?1:0;
    this.background.uniforms.chassis.value=lower?1:0;
    this.uniforms.expose.value=lower?1:full?Math.min(1,3*spec.fraction):1;
  }
}
