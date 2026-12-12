// One navigation model for the studio, 3D viewer and driving lessons.
const $=id=>document.getElementById(id);
const html=document.documentElement;
const menu=['start','tree','lesson','core'];
let entrance,engine,serial=0,homeScroll=0;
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
      engine??=import('./app.js');
      const model=await engine;
      if(ticket===serial)await model.navigate(search);
    }catch(error){
      console.error(error);
      $('progress').hidden=false;$('progress').classList.add('error');
      $('progress-text').textContent='暂时无法显示三维模型。';
      const retry=document.createElement('button');retry.className='retry';retry.textContent='重新加载';
      retry.onclick=()=>location.reload();$('progress').append(retry);
    }
  }else{
    if(engine)engine.then(m=>{if(onHome())m.suspend()}).catch(()=>{});
    html.dataset.screen='home';selectTab('start');
    document.title='AI 系统工程 · Model 3 焕新版';
    entrance??=import('./landing.js');
    const studio=await entrance;
    if(ticket!==serial)return;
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
