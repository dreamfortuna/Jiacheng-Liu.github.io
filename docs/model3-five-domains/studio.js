import * as T from 'three';
import {preview,refine,refineSelection} from './geometry-stream.js';
import {inflate,packet} from './stream.js';
import {finishVertex,finishFragment,backdropVertex,backdropFragment} from './studio-light.js';
import {films} from './film-lessons.js';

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

function gradeTable(rgb){
  if(rgb.length!==32**3*3)throw new Error('色彩表不完整');
  const rgba=new Uint8Array(32**3*4);
  for(let i=0,j=0;i<rgb.length;i+=3,j+=4){
    rgba[j]=rgb[i];rgba[j+1]=rgb[i+1];rgba[j+2]=rgb[i+2];rgba[j+3]=255;
  }
  const t=new T.Data3DTexture(rgba,32,32,32);
  t.minFilter=t.magFilter=T.LinearFilter;t.unpackAlignment=1;t.needsUpdate=true;
  return t;
}
export function openStudio({studio:data,atlas:image,lut}){
  const curve=gradeTable(lut),atlas=new T.Texture(image);
  atlas.needsUpdate=true;
  atlas.flipY=false;atlas.colorSpace=T.NoColorSpace;
  atlas.generateMipmaps=false;atlas.minFilter=T.LinearFilter;
  return {data,atlas,curve};
}

// Each dynamic vehicle gets its own transform and brake state. All paint variants
// reference the same light cards, textures, colour transform and geometry buffers.
export function finishVariant(source,changes={},opacity=1){
  const uniforms={...source.uniforms,...changes,visibility:slot(opacity)};
  const transparent=source.transparent||opacity<1;
  const instanced=!!source.userData.instanced;
  const m=new T.RawShaderMaterial({
    glslVersion:T.GLSL3,defines:instanced?{USE_INSTANCING:1}:{},
    name:source.name,uniforms,vertexShader:finishVertex,fragmentShader:finishFragment,
    side:T.DoubleSide,transparent,depthWrite:!transparent,toneMapped:false
  });
  m.userData.studioMode=uniforms.mode.value;m.userData.instanced=instanced;
  m.forceSinglePass=true;
  return m;
}

export class Studio{
  constructor(view,{data,atlas,curve}){
    this.view=view;this.data=data;this.pending=new Map();this.loaded=new Set();
    this.deck=new Set(data.deck);this.packs=Object.keys(data.packs);this.materials=new Map();this.screens=new Map();
    this.previews=new Map();this.groups=new Map();this.queue=[];this.active=0;
    this.slices=new Map();
    for(const [key,{pack,indices,count}] of Object.entries(data.slices)){
      if(!this.slices.has(pack))this.slices.set(pack,[]);
      this.slices.get(pack).push({key,count,ids:new Set(indices)});
    }
    for(const options of this.slices.values())options.sort((a,b)=>a.count-b.count);
    this.uniforms={atlas:slot(atlas),curve:slot(curve),cards:slot(new Float32Array(data.cards.flat())),cardCount:slot(data.cards.flat().length/20),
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
  material(source,instanced=false){
    const key=source.name+(instanced?'|instances':'');
    if(this.materials.has(key))return this.materials.get(key);
    source.userData.instanced=instanced;
    const screen=source.name.match(/display[01]$/)?.[0];
    if(screen&&!this.screens.has(screen)){
      const t=new T.TextureLoader().load(window.modelFiles[screen],()=>this.redraw());
      t.flipY=false;t.colorSpace=T.SRGBColorSpace;this.screens.set(screen,t);
    }
    const m=finishVariant(source,{
      ...this.uniforms,mode:slot(source.userData.studioMode||0),
      baseColor:slot(source.color.clone()),metallic:slot(source.metalness),roughness:slot(source.roughness),
      screenFace:slot(screen?1:0),screenMap:slot(this.screens.get(screen)||this.uniforms.atlas.value)
    });
    this.materials.set(key,m);return m;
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
    if(next.kind==='lesson'){
      const trace=view.catalog.traces[next.lesson];
      const roots=next.include||trace;
      return this.packs.filter(name=>!micro.has(name)&&(!roots||
        ['coach','rims','chassis'].includes(name)||matches(name,roots)));
    }
    if(next.id===view.catalog.root&&!next.fraction){
      if(next.shot in deckCameras)return this.packs.filter(name=>data.packs[name].some(id=>this.deck.has(id)));
      return ['coach','rims','chassis'];
    }
    const detailed=under(next.id,'computer');
    return this.packs.filter(name=>(detailed||!micro.has(name))&&matches(name,[next.id]));
  }
  redraw(){
    this.view.dirty=true;
    if(this.view.film)this.view.film.lastWidth=0;
  }
  ensure(next){
    const keys=this.needed(next).filter(name=>!this.groups.has(name));
    if(keys.length)return Promise.all(keys.map(key=>this.prepare(key))).then(()=>this.warmShaders());
    if(this.warming)return this.warming;
  }
  warmShaders(){
    if(this.warming)return this.warming;
    if(this.warm)return;
    // KHR_parallel_shader_compile keeps the orthographic view and inputs
    // responsive while the driver links paint and background programs.
    const {renderer,scene,camera}=this.view;
    this.warming=renderer.compileAsync(scene,camera)
      .then(()=>{this.warm=true;})
      .finally(()=>{this.warming=null;});
    return this.warming;
  }
  prepare(name){
    if(this.groups.has(name))return Promise.resolve();
    if(!this.previews.has(name)){
      const job=this.install(name).finally(()=>this.previews.delete(name));
      this.previews.set(name,job);
    }
    return this.previews.get(name);
  }
  async install(name){
    const files=await packet(this.data.streams[name]);
    const group=await preview(files.get(name),this.view.catalog.nodes);
    const {view}=this,{meshes}=group,owners=new Set();
    for(const mesh of meshes){
      const id=mesh.userData.owner;
      if(!view.items.has(id))throw new Error('未找到零件 '+id+' ('+name+')');
      owners.add(id);
    }
    for(const id of this.data.packs[name])if(!owners.has(id))throw new Error('缺少零件 '+id);
    for(const mesh of meshes){
      const id=mesh.userData.owner,m=this.material(mesh.material,mesh.isInstancedMesh);
      const exterior=name==='coach'||name==='rims'||(name==='chassis'&&['brFL','brFR','brRL','brRR'].some(br=>view.descendant(id,br)));
      Object.assign(mesh.userData,{pickId:id,baseMaterial:m,exterior,pack:name,micro:micro.has(name)});
      mesh.material=m;mesh.visible=false;
      mesh.position.sub(vec(this.data.anchors[id]));
      if(mesh.isInstancedMesh)mesh.computeBoundingBox();
      if(!view.leafMeshes.has(id))view.leafMeshes.set(id,[]);
      view.leafMeshes.get(id).push(mesh);
      view.items.get(id).ob.add(mesh);
    }
    this.groups.set(name,group);
    this.redraw();
  }
  async loadPack(name){
    if(this.loaded.has(name))return;
    if(this.pending.has(name))return this.pending.get(name);
    const task=(async()=>{
      const slice=this.data.slices[name],base=slice?.pack||name;
      await this.prepare(base);
      let cached=false;
      if(slice&&'caches' in window){
        try{cached=!!(await caches.match(window.modelFiles[base]));}catch{/* HTTP-only browsing */}
      }
      if(cached||slice&&this.pending.has(base))await this.loadPack(base);
      else if(slice){
        try{
          const bytes=await inflate(name,'low');
          await refineSelection(bytes,this.groups.get(base),slice);
        }catch{
          // A missing selection must never block the original full-detail asset.
          await this.loadPack(base);
        }
      }else await refine(await inflate(name,'low'),this.groups.get(name));
      this.loaded.add(name);
      this.redraw();
    })().finally(()=>this.pending.delete(name));
    this.pending.set(name,task);
    return task;
  }
  visibleGeometry(next){
    if(next.kind==='film'){
      const f=this.view.film;
      const active=new Set();
      // Include currently hidden actors that can enter the moving frame.
      for(const root of [f.ego,f.neighbor,f.cutaway.skin,...f.cutaway.visible.map(([,part])=>part.group)])
        root.traverse(o=>{if(o.isMesh)active.add(o.geometry);});
      return active;
    }
    if(next.kind==='tree')return new Set(this.view.picks.map(o=>o.geometry));
    return null;
  }
  detailFor(name,active){
    if(!active||!this.slices.has(name)||this.loaded.has(name)||this.pending.has(name))return name;
    const chosen=[];
    this.groups.get(name).geometries.forEach((g,k)=>{if(active.has(g))chosen.push(k);});
    if(!chosen.length)return null;
    const covered=this.slices.get(name).filter(s=>chosen.every(i=>s.ids.has(i)));
    return (covered.find(s=>this.loaded.has(s.key)||this.pending.has(s.key))||covered[0])?.key||name;
  }
  // Resolve only currently visible packs. Queued work follows the latest
  // view. In-flight requests can finish and stay useful for the return trip.
  enhance(next){
    const names=this.needed(next);
    // Prioritize the most visible surfaces before fine components on narrow links.
    const priority=['coach','rims','chassis','pcb'];
    if(next.kind==='film'||next.id===this.view.catalog.root&&!next.shot)
      names.sort((a,b)=>(priority.includes(a)?priority.indexOf(a):99)-(priority.includes(b)?priority.indexOf(b):99));
    const active=this.visibleGeometry(next);
    this.target=names.map(name=>this.detailFor(name,active)).filter(Boolean);
    this.queue=this.target.filter(key=>!this.loaded.has(key)&&!this.pending.has(key));
    this.failed=new Set();
    this.progress();
  }
  progress(){
    const retry=document.getElementById('retry-detail');
    if(this.target.every(key=>this.loaded.has(key))){
      if(document.body.dataset.quality!=='full')performance.mark('model:detail');
      document.body.dataset.quality='full';
      retry.hidden=true;
      return;
    }
    document.body.dataset.quality='preview';
    retry.hidden=!this.failed.size;
    retry.onclick=()=>{
      this.queue.push(...this.failed);this.failed.clear();this.progress();
    };
    while(this.active<2&&this.queue.length){
      const key=this.queue.shift();
      this.active++;
      this.loadPack(key).catch(error=>{
        console.warn(error);
        if(this.target.includes(key))this.failed.add(key);
      }).finally(()=>{this.active--;this.progress();});
    }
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
