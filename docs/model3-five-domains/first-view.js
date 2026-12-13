import {startRoad} from './first-road.js';
import {lessonNames,topics} from './curriculum.js';
window.modelThumbnails=__THUMBNAILS__;

const first=document.getElementById('fast-view');
const inert=value=>document.getElementById('modelSpace')?.toggleAttribute('inert',value);
const domains=__DOMAINS__;
const courses=__COURSES__;
for(const [key,item] of Object.entries(courses))item.title=lessonNames[key]||topics[key]?.title||item.title;
const covers={__proto__:null,ap:'board',ch:'axle',hv:'chassis',body:'tail',cab:'ice',computer:'twin',
  apboard:'ape',mcu:'ice','ape-soc-a':'chip','ape-soc-b':'chip',wheels:'wheel',lf:'lamp',
  pack:'chassis',drives:'axle',steer:'axle',br:'wheel',harness:'ports'};
const shots=['hero','lamp','wheel','tail','chassis','axle','ports'];
const homeName='Model 3 焕新版';
const anchor=(url,label,selected)=>'<a data-route href="./?'+url+'"'+(selected?' aria-current="true"':'')+'>'+label+'</a>';
let open=false;
export function closeFirst(){
  window.firstScene?.close();window.firstScene=null;
  first.hidden=true;first.dataset.visible='false';first.replaceChildren();
  inert(false);document.body.removeAttribute('data-starting');open=false;
}
function showCar(params){
  const id=params.get('node')||'',name=id.split('/')[0];
  const family=domains.find(([k,,items])=>k===name||items.some(([child])=>child===name));
  const detail=family?.[2].find(([child])=>child===name);
  const model=family&&!detail?family[1]:detail?.[1]||({apboard:'智驾计算板',mcu:'信息娱乐板','ape-soc-a':'芯片封装','ape-soc-b':'芯片封装'})[name];
  const pose=params.get('shot');
  const key=pose==='twin'?'twin':shots.includes(pose)?pose:covers[name]||covers[family?.[0]]||'hero';
  const still=key==='hero'?' style="background-image:url('+window.modelThumbnails.hero+')"':'';
  const asset=key+(innerWidth<=680?'-sm':'');
  const domainPhoto=family?.[0]===name&&window.modelFiles['domain/'+name];
  const full=domainPhoto||(key==='hero'&&!navigator.onLine?window.modelThumbnails.hero:
    window.modelFiles['media/'+asset]||'media/'+asset+'.webp');
  const list=domains.map(([k,label])=>anchor('node='+k,label,name===k)).join('');
  const links=family?family[2].map(([k,label])=>anchor('node='+k,label,k===name)).join(''):list;
  const tools=shots.map((s,i)=>anchor('view=tree'+(i?'&amp;shot='+s:''),['整车','前灯','车轮','车尾','底盘','前桥','接口'][i],key===s)).join('');
  const expanded=id==='HIGHLAND'&&params.get('assembled')!=='1';
  const canExpand=(!id||id==='HIGHLAND')&&['hero','lamp','wheel','tail'].includes(key);
  const photo='<img class="quick-image" src="'+full+'" alt="'+(model||homeName)+'" fetchpriority="low">';
  const view=expanded?'<div class="domain-layout">'+domains.map(([k,label],i)=>
    '<a data-route href="./?node='+k+'"><img alt="" src="'+window.modelFiles['domain/'+k]+'">'+
    '<span><small>0'+(i+1)+'</small>'+label+'</span></a>').join('')+'</div>':
    canExpand?'<a class="quick-expand" href="./?node=HIGHLAND" data-route aria-label="展开五大功能域">'+photo+'</a>':photo;
  return '<div class="quick-rail"><h2>装配目录</h2>'+anchor('view=tree','整车装配',!id)+list+'</div>'+
    '<div class="quick-car"><div class="quick-head"><small>2024　 /　MODEL 3</small><h1>'+(expanded?'五大功能域':model||homeName)+'</h1></div>'+
    '<div class="quick-media"'+(expanded?'':still)+'><div class="quick-poses">'+tools+'</div>'+view+'</div>'+
    '<div class="quick-inspect">'+(expanded?'<div class="quick-actions">'+anchor('view=tree','合拢本层')+anchor('lesson=overview','开始系统讲解')+'</div>':
      '<h2>'+(family?family[1]:'五大功能域')+'</h2><div>'+links+'</div>')+
    (!family&&!expanded?'<div class="quick-actions">'+anchor('node=HIGHLAND','展开五大功能域')+anchor('lesson=overview','开始系统讲解')+anchor('case=cutin','弯道切入')+'</div>':'')+'</div></div>';
}
function showCourse(key){
  const lessons=Object.entries(courses);
  const related=lessons.filter(([,course])=>course.core===courses[key].core);
  const links=related.map(([k,{title}])=>anchor(k==='cutin-case'?'case=cutin':'lesson='+k,title,k===key)).join('');
  return '<div class="quick-rail"><h2>'+(courses[key].core?'智驾课堂':'系统演示')+'</h2>'+links+'</div>'+
    '<div class="quick-film"><div class="quick-head"><h1>'+courses[key].title+'</h1>'+
    '<div class="quick-transport"><button type="button"></button><input type="range" min="0" max="12" step="0.05" value="0" aria-label="工况进度（秒）"><output></output></div>'+
    '<p></p></div><div class="quick-road"><canvas aria-label="本车与道路参与者实时俯视图"></canvas><span>道路俯视</span></div>'+
    '<div class="quick-telemetry"><div class="quick-steps">'+('<span></span>'.repeat(4))+'</div>'+
    '<div class="quick-values">'+('<div class="quick-value"><small></small><b></b></div>'.repeat(4))+'</div></div></div>';
}
export function openFirst(params){
  if(open)closeFirst();
  const key=params.has('stage')||params.has('step')?'':params.get('lesson')||
    (params.get('case')==='cutin'||params.get('view')==='classroom'?'cutin-case':params.get('view')==='adas'?'vision':'');
  const drive=Object.hasOwn(courses,key);
  first.innerHTML=drive?showCourse(key):showCar(params);
  inert(true);document.body.dataset.starting='true';first.hidden=false;open=true;
  if(drive)window.firstScene=startRoad(first,key);
  else{
    const image=first.querySelector('.quick-image');
    if(image)image.onload=()=>image.closest('.quick-media').style.backgroundImage='';
  }
  first.dataset.visible='true';performance.mark(drive?'first:motion':'first:catalogue');
}
document.addEventListener('model-ready',closeFirst);
export function firstError(){
  if(!open||first.querySelector('.quick-retry'))return;
  const retry=document.createElement('button');
  retry.type='button';retry.className='quick-retry';retry.textContent='三维模型暂不可用 · 重试';
  retry.onclick=()=>location.reload();first.append(retry);
}
document.addEventListener('model-failed',firstError);
