import * as T from 'three';
import {finishVariant} from './studio.js';
import {AdasOverlays} from './adas-overlays.js';
import {duration,sample} from './cutin-motion.js';
import {courseRun} from './course-motion.js';
import {topics} from './curriculum.js';
import {buildCourseRoad} from './course-road.js';
import {films,palette,lessonReadout,transit,packetPosition} from './film-lessons.js';
import {VehicleCutaway} from './vehicle-cutaway.js';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const el=id=>document.getElementById(id);
const color=(value,opacity=1)=>new T.MeshBasicMaterial({color:value,transparent:opacity<1,opacity,depthWrite:opacity===1,side:T.DoubleSide});
const radToDeg=T.MathUtils.radToDeg;
import {slowStart,slowEnd,advanceFilm,cutinCaption} from './lesson-clock.js';

function lamp(parent,position,c,r=.09){
  const mat=color(c);mat.depthTest=false;
  const obj=new T.Mesh(new T.SphereGeometry(r,12,8),mat);
  obj.position.copy(position);obj.renderOrder=12;parent.add(obj);return obj;
}
function signal(parent,points,tint){
  const path=new T.CatmullRomCurve3(points),mat=color(tint,.88);mat.depthTest=false;
  const wire=new T.Mesh(new T.TubeGeometry(path,20,.033,6,false),mat);
  const dot=lamp(wire,points[0],0xffffff,.105);wire.renderOrder=10;parent.add(wire);
  return phase=>{wire.visible=phase>=0;if(wire.visible)dot.position.copy(path.getPointAt(packetPosition(phase)));};
}

function trace(scene,tint,dashed=false){
  const positions=new T.BufferAttribute(new Float32Array(25*3),3);
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',positions);
  const lengths=new T.BufferAttribute(new Float32Array(25),1);
  if(dashed)geometry.setAttribute('lineDistance',lengths);
  const material=dashed?new T.LineDashedMaterial({color:tint,dashSize:.4,gapSize:.25}):new T.LineBasicMaterial({color:tint});
  material.depthTest=false;
  const line=new T.Line(geometry,material);line.frustumCulled=false;line.renderOrder=8;scene.add(line);
  return (visible,pointAt)=>{
    line.visible=visible;if(!visible)return;
    let length=0,prev;
    for(let i=0;i<positions.count;i++){
      const p=pointAt(i/(positions.count-1));positions.setXYZ(i,p.x,.10,p.z);
      if(dashed){if(prev)length+=Math.hypot(p.x-prev.x,p.z-prev.z);lengths.setX(i,length);}
      prev=p;
    }
    positions.needsUpdate=true;if(dashed)lengths.needsUpdate=true;
  };
}

export class CutinFilm {
  constructor(view,inspectPart,source=view){
    this.view=view;this.t=0;this.scene=new T.Scene();
    this.scene.environment=view.scene.environment;
    this.scene.background=new T.Color(0x101e2d);
    this.scene.fog=new T.FogExp2(0x0c1725,.010);
    this.scene.add(new T.HemisphereLight(0xffffff,0x899ba6,2.1));
    const sun=new T.DirectionalLight(0xfff5e5,2.6);sun.position.set(-8,14,7);this.scene.add(sun);
    this.wideCamera=new T.OrthographicCamera(-15,15,10,-10,.1,250);
    this.trackingCamera=new T.PerspectiveCamera(45,1,.08,200);
    this.shots=new Map();
    el('road-camera').onclick=e=>{
      if(!e.target.dataset.lens)return;
      this.shots.set(this.key,e.target.dataset.lens);this.pickCamera();this.draw();
    };
    this.frontView=new T.PerspectiveCamera(42,16/9,.1,180);
    const builder=new AdasOverlays(source);builder.memo=new Map();builder.group=new T.Group();
    builder.exterior(true,true);
    this.ego=new T.Group();this.scene.add(this.ego);
    const {origin}=builder.axes();
    const wheelRadius=view.records.get('wheelFL').half[1],floor=origin.y-wheelRadius;
    const body=builder.group;body.position.set(-origin.x,-floor,-origin.z);this.ego.add(body);
    this.wheels=[];
    for(const key of ['wheelFL','wheelFR','wheelRL','wheelRR']){
      const hub=builder.at(key),pivot=new T.Group(),spin=new T.Group();
      pivot.position.copy(hub);body.add(pivot);pivot.add(spin);
      spin.name='roll-'+key;
      for(const mesh of body.children.slice()){
        const id=mesh.userData.sourcePart;
        if(!id)continue;
        const corner=key.slice(-2);
        const wheel=view.descendant(id,key),brake=view.descendant(id,'br'+corner);
        if(!wheel&&!brake)continue;
        mesh.matrix.premultiply(new T.Matrix4().makeTranslation(-hub.x,-hub.y,-hub.z));
        // The calipers follow the steering knuckle, while each disc turns with its hub.
        const rolling=wheel||view.descendant(id,'disc'+corner);
        (rolling?spin:pivot).add(mesh);
      }
      this.wheels.push({pivot,spin,front:key.startsWith('wheelF')});
    }
    this.neighbor=this.ego.clone(true);
    this.scene.add(this.neighbor);
    this.leadWheels=this.wheels.map(w=>this.neighbor.getObjectByName(w.spin.name));
    this.finishes=[this.ego,this.neighbor].map((car,index)=>{
      const defs={vehicle:{value:new T.Matrix4()},brake:{value:0},expose:{value:0},macro:{value:0},amber:{value:index}};
      const cache=new Map();
      car.traverse(mesh=>{
        if(!mesh.isMesh)return;
        const src=mesh.material;
        if(!cache.has(src))cache.set(src,finishVariant(src,defs));
        mesh.material=cache.get(src);
      });
      return defs;
    });
    // Sample the same contact field as the turntable, in vehicle coordinates.
    const shadow=new T.ShaderMaterial({
      uniforms:{atlas:view.bank.uniforms.atlas},depthWrite:false,transparent:true,
      vertexShader:`varying vec2 coord;void main(){
        coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader:`uniform sampler2D atlas;varying vec2 coord;
      void main(){
        float a=texture2D(atlas,vec2((384.+512.*coord.x)/896.,coord.y)).r;
        vec2 r=abs((coord-.5)*vec2(8.,6.))-vec2(1.4375,.792);
        float edge=1.-smoothstep(.38,.499,max(abs(coord.x-.5),abs(coord.y-.5)));
        gl_FragColor=vec4(.008,.011,.016,edge*min(.96,a*.91+.68*exp(-dot(r,r)*42.)));
      }`
    });
    const contact=new T.Mesh(new T.PlaneGeometry(8,6),shadow);
    contact.rotation.x=-Math.PI/2;contact.position.y=.043;contact.renderOrder=-6;
    this.ego.add(contact);this.neighbor.add(contact.clone());
    const local=id=>builder.at(id).sub(V(origin.x,floor,origin.z));
    const lens=local('forward0'),board=local('apboard'),rack=local('epas'),brake=local('hcu');
    const verts=[];
    for(let i=0;i<18;i++){
      const l=.42+(2.9-.42)*i/18,r=.42+(2.9-.42)*(i+1)/18;
      verts.push(V(),V(14*Math.cos(l),-.55,-14*Math.sin(l)),V(14*Math.cos(r),-.55,-14*Math.sin(r)));
    }
    const sideFan=new T.BufferGeometry().setFromPoints(verts);
    this.sideCone=new T.Mesh(sideFan,color(0xb294ff,.19));this.sideCone.position.copy(local('bpL'));this.ego.add(this.sideCone);
    this.futureKeep=trace(this.scene,0xffcb55,true);this.futureMerge=trace(this.scene,0x62ecff);
    this.history=trace(this.scene,0xb39bff);
    this.estimate=new T.Mesh(new T.TorusGeometry(.9,.065,8,36),color(0xbc93ff));
    this.estimate.rotation.x=Math.PI/2;this.scene.add(this.estimate);
    this.sensor=lamp(this.ego,lens,0x4ae6ff);
    const fan=new T.BufferGeometry().setFromPoints([V(),V(20,-lens.y+.07,-8.8),V(20,-lens.y+.07,8.8)]);
    this.cone=new T.Mesh(fan,color(0x1ed6ff,.18));this.cone.position.copy(lens);this.ego.add(this.cone);
    this.target=new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(4.7,1.8,2.14)),new T.LineBasicMaterial({color:0x19e1e4}));
    this.scene.add(this.target);
    this.chip=lamp(this.ego,board,0xffcf49,.16);
    this.observe=signal(this.ego,[lens,lens.clone().lerp(board,.5).add(V(0,.23,0)),board],0x30deec);
    this.steerLine=signal(this.ego,[board,board.clone().lerp(rack,.5).add(V(0,.25,0)),rack],0xffcb46);
    this.brakeLine=signal(this.ego,[board,brake.clone().add(V(0,.22,0)),brake],0xfd7666);
    this.wheelRadius=wheelRadius;
    this.cutaway=new VehicleCutaway(source,builder,inspectPart);
  }
  setup(key){
    this.key=key;this.pickCamera();this.cutaway.configure(key);
    this.run=courseRun(key);this.scenario=this.run.sample;
    // Integrate the adjacent vehicle's actual trajectory once. Random seeks keep wheel phase.
    this.leadTravel=new Float32Array(duration*20+1);
    let prev=this.scenario(0);
    if(prev.neighbor!==false)for(let i=1;i<this.leadTravel.length;i++){
      const next=this.scenario(i/20);
      this.leadTravel[i]=this.leadTravel[i-1]+Math.hypot(next.nx-prev.nx,next.nz-prev.nz);
      prev=next;
    }
    this.roadscape?.dispose();this.roadscape=buildCourseRoad(this.run);this.scene.add(this.roadscape.root);
    this.allowed=new Set(films[key].paths.map(p=>p.clock));
    el('subtitle').textContent=topics[key]?.question||this.run.title||'弯道切入与跟车减速';
    el('drive-instruments').hidden=key!=='drive';
    el('film-inset').hidden=!['cutin-case','vision','perception','prediction','compute','overview','longitudinal','turn','ego'].includes(key);
    const channels={vision:'观测',steering:'转向 / 运动',braking:'制动',feedback:'反馈',power:'供电 / 电能',cooling:'冷却液',compute:'计算 / 提示'};
    const legend=el('cut-key');legend.replaceChildren();
    for(const kind of new Set(films[key].paths.map(p=>p.kind))){
      const k=document.createElement('span');k.textContent=channels[kind];k.style.setProperty('--channel','#'+palette[kind].toString(16).padStart(6,'0'));legend.append(k);
    }
    el('film-case-meters').hidden=key!=='cutin-case';el('film-topic-meters').hidden=key==='cutin-case';
    el('branch-status').hidden=key!=='cutin-case';
    el('film-topic-meters').replaceChildren();
    if(key!=='cutin-case')for(let i=0;i<4;i++){
      const block=document.createElement('div');block.append(document.createElement('span'),document.createElement('strong'));el('film-topic-meters').append(block);
    }
    ['前视采样','目标跟踪','智驾计算','底盘响应'].forEach((s,i)=>el('film-chain').children[i].textContent=s);
  }
  open(t=0,autoplay=true,key='cutin-case'){
    if(this.prepared!==key)this.setup(key);
    this.prepared=null;
    this.t=t;this.running=autoplay&&t<duration;this.last=null;this.lastText=-1;this.lastWidth=0;
    this.view.film=this;this.draw();
  }
  async prime(key){
    this.setup(key);
    this.prepared=key;
    const renderer=this.view.renderer;
    await Promise.all([renderer.compileAsync(this.scene,this.camera),
      renderer.compileAsync(this.cutaway.scene,this.cutaway.camera)]);
    this.primeBuffers(key);
  }
  primeBuffers(key){
    // compileAsync links the programs, but the first draw still has to create
    // the VAOs and upload shared vertex data and textures. On an idle landing
    // page prime each pass separately on the hidden, scissored canvas.
    const {renderer}=this.view;
    const allowed=()=>this.view.suspended&&this.prepared===key&&!document.hidden&&
      document.documentElement.dataset.screen==='home'&&!document.body.dataset.state&&
      !navigator.connection?.saveData&&!/2g/.test(navigator.connection?.effectiveType)&&
      !document.querySelector('dialog[open]')&&
      !Array.from(document.querySelectorAll('#landing video')).some(v=>!v.paused)&&
      !renderer.getContext().isContextLost();
    if(!window.requestIdleCallback||!allowed())return;
    const pass=(road,attempts=3)=>requestIdleCallback(deadline=>{
      if(!allowed())return;
      if(deadline.timeRemaining()<8){
        if(attempts>0)requestAnimationFrame(()=>pass(road,attempts-1));
        return;
      }
      const viewport=renderer.getViewport(new T.Vector4());
      const scissor=renderer.getScissor(new T.Vector4()),enabled=renderer.getScissorTest();
      try{
        renderer.setScissorTest(true);renderer.setScissor(0,0,6,6);renderer.setViewport(0,0,6,6);
        if(road){
          this.track(1.5);
          renderer.render(this.scene,this.camera);
        }else renderer.render(this.cutaway.scene,this.cutaway.camera);
      }finally{
        renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(enabled);
      }
      if(road)requestAnimationFrame(()=>pass(false));
      else performance.mark('model:buffers');
    });
    pass(true);
  }
  pickCamera(){
    this.lens=this.shots.get(this.key)||(['prediction','perception','vision'].includes(this.key)?'wide':'chase');
    for(const b of el('road-camera').children)b.setAttribute('aria-pressed',String(b.dataset.lens===this.lens));
    this.camera=this.lens==='wide'?this.wideCamera:this.trackingCamera;
  }
  track(aspect){
    // A perspective shot follows the yaw and slope continuously. Fit both actors before
    // shifting the optical centre, so a cut-in remains visible on portrait displays too.
    const near=this.lens==='near',cam=this.trackingCamera;
    const eye=near?V(6.1,1.74,6.5):V(-6.95,4.06,3.45);
    cam.position.copy(eye.applyQuaternion(this.ego.quaternion)).add(this.ego.position);
    cam.lookAt(this.ego.position.clone().add(V(0,.73,0)));cam.updateMatrixWorld();
    const bounds=new T.Box2(),q=V(),uv=new T.Vector2();
    for(const car of [this.ego,this.neighbor]){
      if(car===this.neighbor&&(near||!car.visible))continue;
      for(const x of [-2.38,2.38])for(const y of [.005,1.5])for(const z of [-.99,.99]){
        q.set(x,y,z).applyMatrix4(car.matrix).applyMatrix4(cam.matrixWorldInverse);
        if(q.z<-.4)bounds.expandByPoint(uv.set(-q.x/q.z,-q.y/q.z));
      }
    }
    const size=bounds.getSize(new T.Vector2()),center=bounds.getCenter(new T.Vector2());
    const tan=Math.max(.15,size.x/(aspect*(near?1.81:1.69)),size.y/(near?1.54:1.57));
    cam.aspect=aspect;cam.fov=radToDeg(2*Math.atan(tan));cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[8]=center.x/(tan*aspect);
    cam.projectionMatrix.elements[9]=center.y/tan+(near?.095:.015);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
  pause(){this.running=false;this.last=null;this.updateControls();}
  toggle(){
    if(this.t>=duration)this.t=0;
    this.running=!this.running;this.last=null;this.draw();
  }
  seek(t){this.t=Math.max(0,Math.min(duration,t));this.last=null;this.draw();}
  updateControls(){
    el('film-play').textContent=this.running?'暂停':this.t>=duration?'重播':'播放';
    el('film-play').setAttribute('aria-pressed',String(this.running));
    el('film-time').textContent=this.t.toFixed(1)+' / '+duration+' s';el('film-seek').value=this.t;
    el('film-seek').style.setProperty('--now',100*this.t/duration+'%');
    el('film-play').setAttribute('aria-label',el('film-play').textContent);
    el('film-play').title=el('film-play').textContent;
    if(this.key==='cutin-case')this.updatePlots();
  }
  updatePlots(){
    if(!this.traces){
      const ns='http://www.w3.org/2000/svg',samples=Array.from({length:121},(_,i)=>sample(i/10));
      this.traces=['speed','gap','steer','accel'].map((field,i)=>{
        const values=samples.map(f=>f[field]),lo=Math.min(...values),hi=Math.max(...values);
        const chart=document.createElementNS(ns,'svg');chart.setAttribute('viewBox','-3 -3 126 34');
        chart.setAttribute('aria-hidden','true');chart.setAttribute('class','wave');
        const path=document.createElementNS(ns,'path'),dot=document.createElementNS(ns,'circle');
        const y=x=>27-26*(x-lo)/(hi-lo||1);
        path.setAttribute('d',values.map((v,i)=>(i?'L':'M')+i+' '+y(v).toFixed(2)).join(''));
        path.setAttribute('pathLength',120);dot.setAttribute('r',2.8);
        const track=path.cloneNode();track.setAttribute('opacity','.2');chart.append(track,path,dot);
        el('film-case-meters').children[i].append(chart);
        return t=>{path.setAttribute('stroke-dasharray',t*10+' 125');dot.setAttribute('cx',t*10);dot.setAttribute('cy',y(this.frame[field]));};
      });
    }
    this.traces.forEach(fn=>fn(this.t));
  }
  lessonReadout(a){
    const data=lessonReadout(this.key,a);
    const chain=el('film-chain').children,meters=el('film-topic-meters').children;
    data.labels.forEach((label,i)=>{
      chain[i].textContent=label;chain[i].classList.toggle('on',data.conditions[i]);
      meters[i].firstChild.textContent=data.meters[i][0];meters[i].lastChild.textContent=data.meters[i][1];
    });
    const topic=topics[this.key];
    el('film-caption').textContent=topic&&this.t>=duration?topic.closing:data.caption;
    el('film-callout').textContent=data.labels.filter((_,i)=>data.conditions[i]).at(-1)||'Model 3 · 本车';
    if(this.scenario!==sample)el('film-rate').textContent='播放速度 0.55×';
  }
  tick(now){
    const canvas=this.view.canvas;
    if(!this.running&&canvas.clientWidth===this.lastWidth&&canvas.clientHeight===this.lastHeight)return;
    if(this.running&&this.last!==null){
      const dt=Math.max(0,now-this.last)/1000;
      this.t=Math.min(duration,advanceFilm(this.key,this.t,dt));
    }
    this.last=now;if(this.t===duration)this.running=false;
    this.draw();
  }
  draw(){
    const a=this.scenario(this.t),t=this.t;this.frame=a;
    this.roadscape.update(a);
    this.ego.position.set(a.x,a.y||0,a.z);this.ego.rotation.set(0,a.yaw,a.pitch||0,'YXZ');
    this.neighbor.visible=a.neighbor!==false;
    this.neighbor.position.set(a.nx,0,a.nz);this.neighbor.rotation.y=a.nyaw;
    for(const w of this.wheels){w.pivot.rotation.y=w.front?a.steer:0;w.spin.rotation.z=-(a.wheelAngle??a.s/this.wheelRadius);}
    const frame=t*20,index=Math.min(this.leadTravel.length-2,Math.floor(frame));
    const leadTravel=T.MathUtils.lerp(this.leadTravel[index],this.leadTravel[index+1],frame-index);
    for(const w of this.leadWheels)w.rotation.z=-leadTravel/this.wheelRadius;
    this.finishes[0].brake.value=a.accel<-.12?1:0;
    this.finishes[1].brake.value=a.leadBraking?1:0;
    for(const [i,car] of [this.ego,this.neighbor].entries()){
      car.updateMatrix();this.finishes[i].vehicle.value.copy(car.matrix).invert();
    }
    this.target.position.set(a.occluded?a.trackX:a.nx,.91,a.nz);this.target.rotation.y=a.nyaw;
    this.target.visible=this.neighbor.visible&&(a.observed||a.occluded);
    this.target.scale.x=a.occluded?1+2*a.uncertainty/4.7:1;
    this.target.material.toneMapped=false;this.target.material.color.setHex(a.occluded?0xc69cff:this.key==='vision'&&!a.front?0xb294ff:0x19e1e4);
    this.cone.visible=this.allowed.has('image')&&(this.key==='cutin-case'?t>.7:true);this.sensor.visible=this.cone.visible;
    this.sideCone.visible=this.key==='vision'&&a.side;
    const candidates=this.key==='prediction'&&a.observed&&a.nz<3.5;
    this.futureKeep(candidates,u=>({x:a.nx,z:a.nz+u*12}));
    this.futureMerge(candidates,u=>({x:a.nx,z:a.nz+u*(2-u)*Math.max(0,-3-a.nz)}));
    this.history(this.key==='lateral'||this.key==='ego'||this.key==='perception'&&a.detected,u=>{
      if(this.key==='lateral')return this.run.road(a.s-3+u*15);
      const past=this.scenario(Math.max(0,t-(1-u)*1.3));
      return this.key==='ego'?this.run.road(past.estimated):{x:past.trackX,z:past.nz};
    });
    this.estimate.visible=this.key==='ego';
    if(this.estimate.visible){const p=this.run.road(a.estimated);this.estimate.position.set(p.x,.12,p.z);}
    this.chip.visible=this.key==='compute'?a.t>=2.2:a.computing;this.chip.scale.setScalar(1+.18*Math.sin(t*9));
    this.observe(this.allowed.has('image')?transit('image',a):-1);
    this.steerLine(this.allowed.has('steer')?transit('steer',a):-1);
    this.brakeLine(this.allowed.has('brake')?transit('brake',a):-1);
    const canvas=this.view.canvas,cw=canvas.clientWidth,ch=canvas.clientHeight;
    const road=el('road-region'),w=road.clientWidth,h=road.clientHeight;if(!w||!h)return;
    this.lastWidth=cw;this.lastHeight=ch;
    const near=this.lens==='near';
    const observing=this.cone.visible;
    if(this.lens!=='wide'){
      this.chip.visible=this.sensor.visible=false;
      this.observe(-1);this.steerLine(-1);this.brakeLine(-1);
    }
    if(near)this.cone.visible=this.sideCone.visible=false;
    const aspect=w/h,c=Math.cos(a.yaw),s=Math.sin(a.yaw);
    let half;
    if(this.lens==='wide'){
      const follow=this.ego.position.clone();
      if(this.neighbor.visible)follow.copy(this.neighbor.position).sub(this.ego.position).clampLength(0,19).add(this.ego.position);
      else{const ahead=this.run.road(a.s+5);follow.set(ahead.x,ahead.y||0,ahead.z);}
      const center=this.ego.position.clone().lerp(follow,.49);
      const back=aspect>1.4?6:12,side=aspect>1.4?13:6,height=aspect>1.4?12:18;
      this.camera.position.copy(center).add(V(-c*back+s*side,height,s*back+c*side));this.camera.lookAt(center);
      this.camera.updateMatrixWorld();
      const right=V(1,0,0).applyQuaternion(this.camera.quaternion),up=V(0,1,0).applyQuaternion(this.camera.quaternion);
      const diff=follow.clone().sub(this.ego.position);
      half=Math.max(5.3,(Math.abs(diff.dot(right))*.53+3.5)/aspect,Math.abs(diff.dot(up))*.53+3.65);
      Object.assign(this.camera,{left:-half*aspect,right:half*aspect,top:half,bottom:-half});this.camera.updateProjectionMatrix();
    }else{
      this.track(aspect);half=4.7;
    }
    const renderer=this.view.renderer;
    renderer.setScissorTest(true);renderer.setViewport(0,ch-h,w,h);renderer.setScissor(0,ch-h,w,h);
    renderer.render(this.scene,this.camera);
    const inset=el('film-inset'),iw=inset.clientWidth,ih=inset.clientHeight;
    inset.style.visibility=near?'hidden':'';
    if(!near&&!inset.hidden&&iw&&ih){
      const sideView=this.key==='vision'&&!a.front,eye=sideView?this.sideCone:this.sensor;
      inset.firstElementChild.textContent=iw<115?(sideView?'左侧':'前视'):(sideView?'左侧摄像头 · 示意':'前视摄像头 · 示意');
      this.frontView.position.copy(this.ego.localToWorld(eye.position.clone()));
      const axis=sideView?V(Math.cos(1.66),-.06,-Math.sin(1.66)).applyAxisAngle(V(0,1,0),a.yaw):V(c,-.075,-s);
      this.frontView.lookAt(this.frontView.position.clone().add(axis));
      this.frontView.aspect=iw/ih;
      this.frontView.fov=sideView?radToDeg(2*Math.atan(Math.tan(1.24)/this.frontView.aspect)):42;
      this.frontView.updateProjectionMatrix();
      const ix=inset.offsetLeft+inset.clientLeft,iy=ch-inset.offsetTop-inset.clientTop-ih;
      renderer.setScissorTest(true);renderer.setViewport(ix,iy,iw,ih);renderer.setScissor(ix,iy,iw,ih);
      this.ego.visible=false;renderer.setClearColor(0x0e2034,1);
      renderer.render(this.scene,this.frontView);
      this.ego.visible=true;renderer.setClearColor(0,0);
    }
    this.cutaway.draw(renderer,a,ch);renderer.setScissorTest(false);renderer.setViewport(0,0,cw,ch);
    const anchor=a.computing?this.chip:this.sensor;
    const pin=anchor.getWorldPosition(V()).project(this.camera),label=el('film-callout');
    label.style.visibility=near||(this.lens==='chase'&&w<500)?'hidden':'';
    label.style.left=Math.max(75,Math.min(w-75,(1+pin.x)*w/2))+'px';
    label.style.top=Math.max(42,(1-pin.y)*h/2-Math.min(67,h/half*.76+6))+'px';
    if(Math.floor(t*10)!==this.lastText||!this.running||this.last===null){
      label.textContent=!a.observed?'Model 3 · 本车':!a.computing?'摄像头 · 跟踪邻车':!a.requested?'智驾计算 · 评估切入':a.brakeRequest<-.08?'请求左转与减速':'请求保持弯道';
      el('film-rate').textContent=t>=slowStart&&t<slowEnd?'观测与控制慢放 0.18×':'播放速度 0.55×';
      el('film-speed').textContent=(a.speed*3.6).toFixed(1);
      el('road-speed').textContent=(a.speed*3.6).toFixed(1)+' km/h';
      el('film-gap').textContent=a.gap.toFixed(1);
      el('film-steer').textContent=radToDeg(a.steer).toFixed(1)+'°';
      el('film-command').textContent=radToDeg(a.steerRequest).toFixed(1)+'°';
      el('film-brake').textContent=a.brakeRequest.toFixed(1);
      el('film-accel').textContent=a.accel.toFixed(1);
      const lamps=[observing,a.observed,a.computing,a.requested];
      document.querySelectorAll('#film-chain li').forEach((node,i)=>node.classList.toggle('on',lamps[i]));
      el('film-caption').textContent=cutinCaption(a);
      if(this.key!=='cutin-case')this.lessonReadout(a);
      else{
        el('branch-vision').textContent=a.computing?'已接收图像':a.observed?'图像传输中':'监测邻车';
        el('branch-steer').textContent=a.epsReceived?'前轮 '+radToDeg(a.steer).toFixed(1)+'°':a.requested?'传递转角请求':'等待转向请求';
        el('branch-brake').textContent=a.hydraulic?(a.accel<-.06?'制动中':'已释放'):a.brakeReceived?'液压传递中':a.requested?'传递制动请求':'等待制动请求';
      }
      if(this.key==='drive'){
        el('drive-current').value=a.amp;
        el('drive-input').textContent=Math.round(a.amp)+' A';
        el('drive-motor').textContent=Math.round(a.motorRPM)+' rpm';
        el('drive-shaft').textContent=Math.round(a.wheelRPM)+' rpm';
        el('drive-speed').textContent=(a.speed*3.6).toFixed(1)+' km/h';
      }
      this.lastText=Math.floor(t*10);this.updateControls();
    }
  }
}
