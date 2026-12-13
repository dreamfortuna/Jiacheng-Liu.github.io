// Orthographic road view for the first frame. These are the same centreline,
// actor poses, teaching clock and readings used by the perspective 3D camera.
import {courseRun} from './course-motion.js';
import {duration} from './cutin-motion.js';
import {lessonReadout} from './film-lessons.js';
import {advanceFilm,cutinCaption} from './lesson-clock.js';

function paintCar(ctx,x,y,angle,scale,other,braking,tracked,steer){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(scale,scale);
  const box=(x,y,w,h,r,fill)=>{
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();
  };
  if(tracked){
    box(-1.34,-2.66,2.68,5.32,.4,'#54e2fe1c');
    ctx.strokeStyle='#5feeef';ctx.lineWidth=.06;ctx.stroke();
  }
  box(-.9,-2.26,1.99,4.8,.56,'#04091588');
  for(const dx of [-.89,.89]){
    ctx.save();ctx.translate(dx,-1.43);ctx.rotate(-steer);
    box(-.13,-.31,.26,.62,.06,'#09121c');ctx.restore();
    box(dx-.12,1.14,.24,.64,.06,'#09121c');
  }
  const g=ctx.createLinearGradient(-1,0,1,0);
  const paint=other?['#954519','#ffbc50','#dc7012','#ff9b24','#ffb338','#8c3c08']:
    ['#7b1421','#ff7272','#e51f30','#e63442','#ff5163','#7b1421'];
  [0,.085,.2,.7,.88,1].forEach((p,i)=>g.addColorStop(p,paint[i]));
  box(-.94,-2.33,1.88,4.66,.48,g);
  box(-.81,-1.4,1.62,3.22,.46,'#0a1724');
  box(-.65,-1.32,1.3,.64,.17,'#35516b');
  box(-.61,-.53,1.22,1.36,.18,'#182b40');
  box(-.56,1.03,1.12,.65,.13,'#2b4054');
  for(const s of [-1,1]){
    box(.56*s-.19,-2.19,.38,.09,.04,'#fff9eb');
    box(.57*s-.23,2.07,.46,.12,.05,braking?'#fff1ce':'#76101a');
    box(s-.115,-.88,.23,.22,.08,paint[2]);
  }
  if(braking){
    ctx.shadowBlur=12;ctx.shadowColor='#ff270b';
    box(-.76,2.12,1.52,.12,.05,'#ff543c');
  }
  ctx.restore();
}

function roadView(canvas,run,a){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const ratio=Math.min(devicePixelRatio||1,2);
  if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
  }
  const c=canvas.getContext('2d');
  c.setTransform(ratio,0,0,ratio,0,0);
  const scale=Math.min(w/14,h/32),cx=w*.54,cy=h*.77;
  const cs=Math.cos(a.yaw),sn=Math.sin(a.yaw);
  const local=(x,z)=>[cx+((x-a.x)*sn+(z-a.z)*cs)*scale,cy-((x-a.x)*cs-(z-a.z)*sn)*scale];
  const point=(s,d)=>{const p=run.road(s,d);return local(p.x,p.z);};
  const line=(pts,color,width)=>{
    c.beginPath();c.moveTo(...pts[0]);
    for(let i=1;i<pts.length;i++)c.lineTo(...pts[i]);
    c.strokeStyle=color;c.lineWidth=width;c.stroke();
  };
  const start=Math.floor(a.s)-22,end=start+70;
  const lane=(d,color,meters)=>{
    const pts=[];for(let i=start;i<=end;i++)pts.push(point(i,d));
    line(pts,color,meters*scale);
  };
  const ocean=c.createRadialGradient(cx,cy,10,cx,cy,w*.8);
  ocean.addColorStop(0,'#1e4054');ocean.addColorStop(1,'#091522');
  c.fillStyle=ocean;c.fillRect(0,0,w,h);
  for(let i=0;i<w;i+=28)line([[i,0],[i,h]],'#8eacda0c',1);
  for(let i=0;i<h;i+=28)line([[0,i],[w,i]],'#8eacda0c',1);
  const single=run.prop==='crossing';
  if(single){
    const [,y]=point(run.mark,0);
    c.fillStyle='#253749';c.fillRect(0,y-2*scale,w,4*scale);
    line([[0,y-2*scale],[w,y-2*scale]],'#c3d5de',1);
    line([[0,y+2*scale],[w,y+2*scale]],'#c3d5de',1);
  }
  lane(1.8,'#38516a',8.45);lane(1.8,'#233647',7.72);
  lane(5.4,'#a1b3c5',.105);lane(-1.8,'#b2c5d2',.105);
  for(let i=Math.ceil(start/5)*5;i<end;i+=5){
    line([point(i,1.8),point(i+2.5,1.8)],'#d7e3ec',.12*scale);
    for(const d of [5.9,-2.3])line([point(i,d),point(i+.55,d)],'#6de7ed',.19*scale);
  }
  const mark=(s,d,text,color)=>{
    const [x,y]=point(s,d);c.beginPath();c.arc(x,y,12,0,Math.PI*2);
    c.fillStyle=color;c.fill();
    if(text){c.fillStyle='#101e2b';c.font='bold 12px sans-serif';c.textAlign='center';c.fillText(text,x,y+4);}
  };
  if(run.prop==='signal'||run.prop==='stop'){
    line([point(run.mark,1.8),point(run.mark,-1.8)],'#fafafa',.28*scale);
    if(run.prop==='signal')mark(run.mark,-3.25,'',a.light?'#40e9a2':'#ff655b');
  }
  if(run.prop==='limit')mark(run.mark,-3.25,a.t<2?'40':'20','#ffe2b5');
  if(run.prop==='landmark')for(const s of [18,45,69])mark(s,-3.1,String(s),'#7eddfd');
  if(run.prop==='works')for(let s=run.mark;s<=run.mark+25;s+=3)mark(s,2.35,'!','#ff8755');
  if(run.prop==='screen')line([point(25,1.8),point(37,1.8)],'#abb2c6',.52*scale);
  const look=c.createLinearGradient(0,cy,0,0);
  look.addColorStop(0,'#4adaf742');look.addColorStop(1,'#53a0d100');
  c.fillStyle=look;c.beginPath();c.moveTo(cx,cy);
  c.lineTo(cx-.49*h,0);c.lineTo(cx+.49*h,0);c.closePath();c.fill();
  if(a.neighbor!==false){
    const [x,y]=local(a.nx,a.nz);
    paintCar(c,x,y,a.yaw-a.nyaw,scale,true,a.leadBraking,a.detected??a.observed,0);
  }
  paintCar(c,cx,cy,0,scale,false,a.accel<-.08,false,a.steer);
}

export function startRoad(host,key){
  const run=courseRun(key);
  const scene={key,time:0,playing:!document.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches};
  const $=q=>host.querySelector(q);
  const canvas=$('canvas'),seek=$('input'),play=$('button'),meters=[...host.querySelectorAll('.quick-value')];
  const time=$('output'),caption=$('p'),flow=[...host.querySelectorAll('.quick-steps span')];
  let frame=0,last=null,active=true;
  function render(){
    const a=run.sample(scene.time);
    roadView(canvas,run,a);
    const r=key==='cutin-case'?{
      caption:cutinCaption(a),
      labels:['摄像头观测','智驾计算','转向请求','制动响应'],
      conditions:[a.observed,a.computing,a.requested,a.hydraulic],
      meters:[['本车速度',(a.speed*3.6).toFixed(1)+' km/h'],['纵向净距',a.gap.toFixed(1)+' m'],
        ['前轮转角',(a.steer*180/Math.PI).toFixed(1)+'°'],['加速度',a.accel.toFixed(1)+' m/s²']]
    }:lessonReadout(key,a);
    if(caption.textContent!==r.caption)caption.textContent=r.caption;
    flow.forEach((el,i)=>{
      if(el.textContent!==r.labels[i])el.textContent=r.labels[i];
      el.classList.toggle('on',!!r.conditions[i]);
    });
    meters.forEach((el,i)=>{
      const [label,val]=r.meters[i];
      if(el.firstChild.textContent!==label)el.firstChild.textContent=label;
      if(el.lastChild.textContent!==val)el.lastChild.textContent=val;
    });
    const text=scene.playing?'暂停':scene.time>=duration?'重播':'播放';
    if(play.getAttribute('aria-label')!==text){
      play.setAttribute('aria-label',text);play.setAttribute('aria-pressed',String(scene.playing));
      play.textContent=scene.playing?'Ⅱ':'▶';
    }
    time.textContent=scene.time.toFixed(1)+' / '+duration+' s';seek.value=scene.time;
  }
  function tick(now){
    if(!active)return;
    if(scene.playing&&last!==null){
      scene.time=Math.min(duration,advanceFilm(key,scene.time,Math.max(0,(now-last)/1000)));
      if(scene.time>=duration)scene.playing=false;
    }
    last=now;render();
    if(scene.playing)frame=requestAnimationFrame(tick);
  }
  function refresh(){last=null;cancelAnimationFrame(frame);tick(performance.now());}
  play.onclick=()=>{if(scene.time>=duration)scene.time=0;scene.playing=!scene.playing;refresh();};
  seek.oninput=()=>{scene.time=Number(seek.value);scene.playing=false;refresh();};
  const pause=()=>{if(document.hidden){scene.playing=false;refresh();}};
  document.addEventListener('visibilitychange',pause);
  const ro=new ResizeObserver(render);ro.observe(canvas);refresh();
  scene.close=()=>{active=false;cancelAnimationFrame(frame);ro.disconnect();document.removeEventListener('visibilitychange',pause);};
  return scene;
}
