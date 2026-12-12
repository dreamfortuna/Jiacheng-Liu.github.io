import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const el=id=>document.getElementById(id);
async function start(){
  const canvas=el('scene'), stage=canvas.parentElement;
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
  renderer.setClearColor(0,0);
  renderer.toneMapping=T.ACESFilmicToneMapping;
  const scene=new T.Scene();
  const studio=new T.Scene();
  studio.background=new T.Color(0xbccdd1);
  for(const [x,y,z,width,height,depth] of [[0,3,0,5,.1,3],[-3,0,1,.1,2,4],[1,1,-3,4,2,.1]]){
    const lightbox=new T.Mesh(new T.BoxGeometry(width,height,depth),new T.MeshBasicMaterial({color:0xffffff}));
    lightbox.position.set(x,y,z);studio.add(lightbox);
  }
  const pmrem=new T.PMREMGenerator(renderer);
  scene.environment=pmrem.fromScene(studio).texture;pmrem.dispose();
  studio.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});
  scene.add(new T.HemisphereLight(0xffffff,0xb2bfc3,1.6));
  const sun=new T.DirectionalLight(0xfff9ed,2.2);sun.position.set(2,4,3);scene.add(sun);
  const camera=new T.OrthographicCamera(-2,2,1,-1,.01,30);
  const orbit=new OrbitControls(camera,canvas);
  orbit.minZoom=.35;orbit.maxZoom=10;
  const grid=new T.GridHelper(5,40,0x447189,0x395268);
  grid.material.transparent=true;grid.material.opacity=.46;grid.position.y=-.006;scene.add(grid);
  function resetView(){
    orbit.target.set(0,.38,.05);camera.position.set(-1.25,1.95,2.45);
    camera.zoom=1;camera.updateProjectionMatrix();orbit.update();
  }
  function resize(){
    const w=stage.clientWidth,h=stage.clientHeight,aspect=w/h;
    const height=Math.max(1.55,2.6/aspect);
    Object.assign(camera,{left:-height*aspect/2,right:height*aspect/2,top:height/2,bottom:-height/2});
    camera.updateProjectionMatrix();renderer.setPixelRatio(Math.min(devicePixelRatio||1,2.5));renderer.setSize(w,h,false);
    render();
  }
  function render(){renderer.render(scene,camera);}
  resetView();resize();new ResizeObserver(resize).observe(stage);orbit.addEventListener('change',render);
  const gltf=await new GLTFLoader().loadAsync('assets/sbw.glb');
  scene.add(gltf.scene);
  const groups=new Map(),meshes=[];
  let config;
  gltf.scene.traverse(o=>{
    if(o.userData.samples)config=o.userData;
    if(o.userData.assemblyId)groups.set(o.userData.assemblyId,o);
    if(o.isMesh)meshes.push(o);
  });
  const samples=JSON.parse(config.samples),fps=config.fps,stop=config.runEnd,end=config.explodeEnd;
  const mixer=new T.AnimationMixer(gltf.scene),clip=gltf.animations[0];
  // Blender's first key is frame one. Use the exported time origin for mesh and readout synchronization.
  const origin=Math.min(...clip.tracks.map(track=>track.times[0]));
  const action=mixer.clipAction(clip);
  action.play();action.setLoop(T.LoopOnce,1);action.clampWhenFinished=true;
  // Keep the current steering angle while adding Blender's separation offsets.
  const offsets=[];
  for(const track of clip.tracks){
    const binding=T.PropertyBinding.parseTrackName(track.name);
    if(binding.propertyName!=='position')continue;
    const sample=track.createInterpolant();
    const rest=new T.Vector3().fromArray(sample.evaluate(origin+stop));
    const delta=new T.Vector3().fromArray(sample.evaluate(origin+end)).sub(rest);
    if(delta.lengthSq()<1e-10)continue;
    const node=T.PropertyBinding.findNode(gltf.scene,binding.nodeName);
    if(node)offsets.push({node,delta,base:node.position.clone()});
  }
  const fields=document.querySelectorAll('#meters dd');
  const units=['°',' mm',' mm','°','°',' N·m'];
  let t=0,playing=false,exploded=false,unfold=0,last=0,raf=0,selectedMesh=null;
  function paint(){
    const sampleTime=t;
    for(const {node,base} of offsets)node.position.copy(base);
    // Re-enable the action after sampling its final key so scrubbing also works in reverse.
    action.paused=false;action.enabled=true;
    mixer.setTime(origin+t);
    const fraction=unfold*unfold*(3-2*unfold);
    for(const {node,delta,base} of offsets){
      base.copy(node.position);node.position.addScaledVector(delta,fraction);
    }
    const pos=Math.min(samples.length-1,sampleTime*fps),i=Math.floor(pos),j=Math.min(i+1,samples.length-1);
    fields.forEach((field,k)=>{
      const value=T.MathUtils.lerp(samples[i][k],samples[j][k],pos-i);
      field.textContent=value.toFixed(k===5?2:1)+units[k];
    });
    el('time').value=sampleTime;el('clock').textContent=sampleTime.toFixed(1)+' s';
    el('play').textContent=playing?'暂停':t>=stop?'重播':'播放';
    render();
  }
  function schedule(){if(!raf){last=performance.now();raf=requestAnimationFrame(frame);}}
  function frame(now){
    raf=0;const dt=Math.min(.1,(now-last)/1000);last=now;
    if(playing){t=Math.min(stop,t+dt);playing=t<stop;}
    const target=exploded?1:0;
    if(unfold!==target)unfold=T.MathUtils.clamp(unfold+Math.sign(target-unfold)*dt*2,0,1);
    paint();
    if(playing||unfold!==target)raf=requestAnimationFrame(frame);
  }
  el('play').onclick=()=>{if(t>=stop)t=0;playing=!playing;paint();schedule();};
  el('time').oninput=e=>{playing=false;t=Number(e.target.value);paint();};
  el('explode').onclick=()=>{
    playing=false;exploded=!exploded;
    el('play').disabled=el('time').disabled=exploded;
    el('explode').setAttribute('aria-pressed',String(exploded));
    el('explode').textContent=exploded?'合拢总成':'拆开总成';
    if(matchMedia('(prefers-reduced-motion:reduce)').matches)unfold=exploded?1:0;
    paint();schedule();
  };
  el('reset').onclick=()=>{resetView();render();};
  document.addEventListener('visibilitychange',()=>{if(document.hidden){playing=false;paint();}});
  const selector=el('parts'),isolate=el('isolate');
  selector.replaceChildren(new Option('整套转向系统',''));
  const name=o=>o.userData.name||o.name;
  for(const key of ['hand','controller','actuator','linkage','left','right','signals']){
    selector.add(new Option(name(groups.get(key)),key));
  }
  function select(id,mesh=null){
    if(selectedMesh){selectedMesh.material.dispose();selectedMesh.material=selectedMesh.userData.original;selectedMesh=null;}
    if(mesh){
      mesh.userData.original=mesh.material;mesh.material=mesh.material.clone();
      mesh.material.emissive.setHex(0x186660);selectedMesh=mesh;
    }
    selector.value=id;isolate.disabled=!id;
    if(!id)isolate.checked=false;
    for(const [key,g] of groups)g.visible=!isolate.checked||key===id;
    const group=groups.get(id);
    el('desc').textContent=group?(mesh?name(mesh)+'。':'')+group.userData.description:'点选部件，或从列表选择总成。';
    const list=el('children');list.replaceChildren();
    if(group){
      group.traverse(o=>{
        if(!o.isMesh)return;
        const li=document.createElement('li'),btn=document.createElement('button');
        btn.type='button';btn.textContent=name(o);btn.onclick=()=>select(id,o);
        li.append(btn);list.append(li);
      });
    }
    list.parentElement.hidden=!group;render();
  }
  selector.onchange=()=>select(selector.value);isolate.onchange=()=>select(selector.value);
  const ray=new T.Raycaster();let down=null;
  canvas.addEventListener('pointerdown',e=>{down=e.isPrimary&&e.button===0?[e.clientX,e.clientY]:null;});
  canvas.addEventListener('pointercancel',()=>{down=null;});
  canvas.addEventListener('pointerup',e=>{
    if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>6)return;
    down=null;const r=canvas.getBoundingClientRect();
    ray.setFromCamera({x:2*(e.clientX-r.left)/r.width-1,y:1-2*(e.clientY-r.top)/r.height},camera);
    for(const hit of ray.intersectObjects(meshes,false)){
      let g=hit.object;while(g&&!g.userData.assemblyId)g=g.parent;
      if(g?.visible){select(g.userData.assemblyId,hit.object);break;}
    }
  });
  for(const id of ['play','time','explode','reset','parts'])el(id).disabled=false;
  select('');paint();el('load').hidden=true;
}
start().catch(err=>{el('load').textContent='模型加载失败，请刷新重试。'+err.message;console.error(err);});
