import {closeFirst,openFirst,firstError} from './first-view.js';
// One navigation model for the studio, 3D viewer and driving lessons.
const $=id=>document.getElementById(id);
const html=document.documentElement;
const menu=['start','tree','lesson','core'];
// Let streaming HTML start the live timeline as soon as the header exists.
// Binding the later controls must not restart or reset an early interaction.
const direct=html.dataset.screen==='model';
if(direct)openFirst(new URLSearchParams(location.search));
document.addEventListener('DOMContentLoaded',connect,{once:true});
function connect(){
if(direct)$('modelSpace').inert=true;
let primedView=direct;
let entrance,engine,serial=0,homeScroll=0,primed=false;
const runtime=()=>engine??=import(window.modelFiles.engine);
let warmed=false;
async function warm(){
  if(warmed||!onHome()||document.hidden||navigator.connection?.saveData)return;
  warmed=true;
  if(!engine){
    // Hide both request round trips behind the home page, once its hero is visible.
    for(const file of ['catalogue','road']){
      const link=document.createElement('link');
      link.rel='preload';link.as='fetch';link.crossOrigin='anonymous';
      link.fetchPriority='low';link.href=window.modelFiles[file];document.head.append(link);
    }
  }
  try{await (await runtime()).warm();}
  catch{warmed=false;}
}
function prepare(){
  if(primed)return;
  primed=true;
  const net=navigator.connection;
  if(net?.saveData||/2g/.test(net?.effectiveType))return;
  for(const link of document.querySelectorAll('a[data-route][href*="?"]')){
    link.addEventListener('pointerenter',warm,{once:true});
    link.addEventListener('focus',warm,{once:true});
  }
  if(!net||net.effectiveType==='4g'){
    const schedule=()=>setTimeout(()=>window.requestIdleCallback?requestIdleCallback(warm):warm(),600);
    if($('product-shot').complete)schedule();else $('product-shot').addEventListener('load',schedule,{once:true});
  }
}
const onHome=()=>html.dataset.screen==='home';
const scrollState=()=>html.toggleAttribute('data-scrolled',window.scrollY>42);
addEventListener('scroll',scrollState,{passive:true});
scrollState();
const hasModel=p=>['case','lesson','view','node','qa'].some(k=>p.has(k));

function selectTab(name){
  for(const key of menu){
    const a=$('mode-'+key);
    if(key===name)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
    a.setAttribute('aria-pressed',String(key===name));
  }
}
function info(){if(!$('about').open)$('about').showModal();}
$('info').onclick=$('landing-info').onclick=$('sources').onclick=info;
$('close-about').onclick=()=>$('about').close();
$('expand').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await html.requestFullscreen();}
  catch{$('announce').textContent='此设备不支持全屏。'}
};
if(!document.fullscreenEnabled)$('expand').hidden=true;
document.addEventListener('fullscreenchange',()=>{
  $('expand').setAttribute('aria-label',document.fullscreenElement?'退出全屏':'全屏');
  $('expand').title=$('expand').getAttribute('aria-label');
});
history.scrollRestoration='manual';
let locationKey='';
async function display(){
  const search=new URLSearchParams(location.search);
  const prev=onHome(),ticket=++serial;
  locationKey=location.pathname+location.search;
  if(hasModel(search)){
    if(prev){homeScroll=window.scrollY; $('progress').hidden=false;}
    html.dataset.screen='model';
    document.querySelectorAll('#landing video').forEach(v=>v.pause());
    if($('cinema').open)$('cinema').close();
    const course=search.get('case')==='cutin'||search.has('lesson')||['classroom','adas'].includes(search.get('view'));
    selectTab(course?(['turn','brake','overview','drive','coolant'].includes(search.get('lesson'))?'lesson':'core'):'tree');
    window.scrollTo(0,0);
    try{
      if(!document.body.dataset.state&&!primedView)openFirst(search);
      primedView=false;
      document.title=(search.has('case')?'弯道切入与跟车减速':course?'行驶工况':'自由拆解')+' · AI 系统工程';
      // Yield the first paint to the tab selection and timeline before WebGL
      // initialization. Fetch the runtime concurrently, including on first tap.
      const paint=prev&&!document.body.dataset.state&&!document.hidden?
        new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0))):null;
      const [model]=await Promise.all([runtime(),paint]);
      if(ticket===serial)await model.navigate(search);
    }catch(error){
      if(ticket!==serial)return;
      firstError();console.error(error);
      $('progress').hidden=false;$('progress').classList.add('error');
      $('progress-text').textContent='暂时无法显示三维模型。';
      const retry=document.createElement('button');retry.className='retry';retry.textContent='重新加载';
      retry.onclick=()=>location.reload();$('progress').append(retry);
    }
  }else{
    closeFirst();
    if(engine)engine.then(m=>{if(onHome())m.suspend()}).catch(()=>{});
    html.dataset.screen='home';selectTab('start');
    document.title='AI 系统工程 · Model 3 焕新版';
    entrance??=import('./landing.js');
    const studio=await entrance;
    if(ticket!==serial)return;
    prepare();
    const name=location.hash.slice(1);
    if(['landing','drive','computer','chip-detail'].includes(name)){
      await studio.ensureFocus();
      $(name).scrollIntoView();
    }else window.scrollTo(0,homeScroll);
  }
}

document.addEventListener('click',e=>{
  const link=e.target.closest('a[data-route]');
  if(!link||link.target||e.button!==0||e.metaKey||e.altKey||e.ctrlKey||e.shiftKey||e.defaultPrevented)return;
  e.preventDefault();
  if(link.id==='mode-start'||link.classList.contains('wordmark'))homeScroll=0;
  const next=new URL(link.href,location.href);
  if(next.href!==location.href)history.pushState(null,'',next.href);
  display();
});
document.addEventListener('model-view',e=>{
  if(onHome())return;
  const {tab,query,title}=e.detail;
  selectTab(tab);
  document.title=title+' · AI 系统工程';
  const target=location.pathname+'?'+query+(new URLSearchParams(location.search).has('qa')?'&qa=1':'');
  if(locationKey!==target){
    history.replaceState(null,'',target);locationKey=target;
  }
});
addEventListener('popstate',()=>{
  if(locationKey!==location.pathname+location.search)display();
  else if(onHome()){
    const dest=document.getElementById(location.hash.slice(1));
    if(dest)dest.scrollIntoView();else scrollTo(0,0);
  }
});
addEventListener('pagehide',()=>document.querySelectorAll('video').forEach(v=>v.pause()));
display();
// Register only after the first frame. A cache miss always uses the normal
// network path, including on browsers with no service worker support.
if('serviceWorker' in navigator&&window.isSecureContext&&!new URLSearchParams(location.search).has('qa')){
  const prime=async()=>{
    try{
      const registration=await navigator.serviceWorker.register('./model-cache.js',{scope:'./',updateViaCache:'none'});
      const controller=await navigator.serviceWorker.ready;
      const notify=()=>{
        const files=performance.getEntriesByType('resource').filter(r=>r.workerStart===0).map(r=>r.name);
        controller.active?.postMessage('prime');
        if(files.length)controller.active?.postMessage(files);
      };
      notify();
      document.addEventListener('model-ready',notify,{once:true});
      registration.installing?.addEventListener('statechange',()=>{
        if(registration.active?.state==='activated')notify();
      });
    }catch{/* Private browsing and read-only storage use HTTP caching. */}
  };
  addEventListener('load',()=>setTimeout(prime,300),{once:true});
}
}
