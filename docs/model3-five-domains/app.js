import {VehicleView} from './viewer.js';
import {openStudio,skateboard,deckCameras,plate} from './studio.js';
import {catalogue,packet} from './stream.js';
import {routes,topics,topicGroups,lessonNames} from './curriculum.js';
import {AdasLab,labDefaults} from './adas-lab.js';
import {AdasOverlays,overlayScope,overlayLegend} from './adas-overlays.js';
import {CutinFilm} from './cutin-film.js';

const assemblyShots={
  hero:['整车','点击车身展开五大功能域，逐级查看总成、零件与接口。'],
  lamp:['前灯','前照灯外透镜下方依次可见光导、投射透镜与反射器。'],
  wheel:['车轮','轮辐内侧为制动盘与制动钳。点选轮胎或轮辋可拆开右前轮。'],
  tail:['车尾','观察后风挡、行李厢盖与左右后组合灯之间的装配边界。'],
  chassis:['底盘','高压动力电池位于两轴之间。点选电池、电驱、悬架或车轮进入对应总成。'],
  axle:['前桥','前电驱通过两根半轴向轮端传递扭矩。'],
  ports:['接口','前逆变器与驱动电机相连，橙色线束提供高压电能。']
};
const el=id=>document.getElementById(id);
const make=(tag,text='',cls='')=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
const colors={ap:'#bc5839',cab:'#588396',lv:'#ba8952',net:'#579286',hv:'#bd7935',ch:'#526e80',th:'#5d929a',body:'#7f8081'};
const escapeState=s=>({...s});
const normalize=s=>s.toLocaleLowerCase().replace(/[\s()（）·-]/g,'');
let model,notes,core,nodes,lessons,view,lab,overlays,ready=false,treeHistory=[],mode='tree',resumePoint=null,caseBookmark=null;
let state={kind:'tree',id:'HIGHLAND',fraction:0};
let lessonMenu=false,query='',labelsOn=true;
let navigation=0,playing=false,timer=0;
let film=null,initializing,routeTicket=0;
function routeChanged(){
  const isCase=(state.course||state.lesson)===model.caseStudy.id;
  const query=state.kind==='tree'?(state.id===model.root&&!state.fraction?'view=tree':'node='+encodeURIComponent(state.id)+(state.fraction?'':'&assembled=1'))+(state.shot?'&shot='+state.shot:''):
    (isCase?'case=cutin':'lesson='+encodeURIComponent(state.course||state.lesson))+
    (state.kind==='lesson'?'&'+(isCase?'stage':'step')+'='+(state.step+1):'');
  document.dispatchEvent(new CustomEvent('model-view',{detail:{tab:mode,query,title:el('heading').textContent}}));
}
const evidenceNames={oem:'Tesla 公开资料',principle:'通用工程原理',example:'教学示例'};
const isCore=()=>state.kind==='lesson'&&lessons.get(state.lesson)?.core===true;
const inCase=()=>state.kind==='lesson'&&state.lesson===model.caseStudy.id;
function moduleId(){return currentStep().module||state.lesson;}
function moduleStage(){return inCase()?currentStep().stage-1:state.step;}
function parametersFor(key,index){
  const part=lessons.get(key).steps[index];
  return part.module?{variant:part.variant,value:part.value}:labDefaults(key);
}
function button(label,fn,css=''){
  const b=make('button',label,css);b.type='button';b.addEventListener('click',fn);return b;
}
function trail(id){const chain=[];for(let n=nodes.get(id);n;n=nodes.get(n.parent))chain.unshift(n);return chain;}
function currentStep(){return lessons.get(state.lesson).steps[state.step];}
function courseInfo(){return state.kind==='lesson'?currentStep():null;}
function currentId(){return courseInfo()?.id||state.id;}
function snapshot(){return {state:state.kind==='film'?{...state,time:film.t,paused:true}:escapeState(state),camera:view.snapshot(),mode};}
function resetSearch(){query='';el('search').value='';}
function transition(next,options={}){
  if(!ready)return;
  const {push=true,pose=null,immediate=false,resetDir=false,advance=false}=options;
  const sequence=++navigation;
  if(!advance)pauseTour();
  const progress=el('progress');
  progress.classList.remove('error');progress.querySelector('.retry')?.remove();
  const overview=next.kind==='tree'&&next.id===model.root||next.kind==='lesson'&&next.lesson==='overview';
  if(next.kind==='lesson'&&lessons.get(next.lesson).core){
    const part=lessons.get(next.lesson).steps[next.step];
    next.include=overlayScope(part.module||next.lesson,part.module?part.stage-1:next.step,part,next)?.include;
  }
  const load=view.bank.ensure(next)||(!document.body.dataset.state&&next.kind==='film'&&primeFilm(next.course));
  if(load){
    view.film?.pause();
    document.body.dataset.catalog='false';
    progress.hidden=false;el('progress-text').textContent=next.kind==='film'?'载入行驶工况…':overview?'载入整车…':'载入零件…';
    load.then(()=>{
      if(sequence===navigation&&!view.suspended)transition(next,options);
    }).catch(error=>{
      if(sequence!==navigation)return;
      document.dispatchEvent(new Event('model-failed'));
      console.error(error);
      progress.classList.add('error');el('progress-text').textContent='暂时无法显示模型。';
      progress.append(button('重新加载',()=>transition(next,options),'retry'));
    });
    return;
  }
  progress.hidden=true;
  if(next.kind==='film'&&window.firstScene?.key===next.course){
    next.time=window.firstScene.time;next.paused=!window.firstScene.playing;
  }
  if(push&&(view.scope||view.film)){treeHistory.push(snapshot());if(treeHistory.length>80)treeHistory.shift();}
  if(view.film){film.pause();view.film=null;view.controls.enabled=true;view.dirty=true;}
  state=next;mode=next.kind==='film'?(lessons.get(next.course).core?'core':'lesson'):isCore()?'core':next.kind==='lesson'?'lesson':'tree';lessonMenu=false;resetSearch();
  render(resetDir,pose,immediate||!view.scope);
  routeChanged();
  performance.mark('model:interactive');
  document.dispatchEvent(new Event('model-ready'));
  view.bank.enhance(next);
  if(!el('film-return').hidden)el('film-return').focus({preventScroll:true});
  if(next.kind==='lesson'&&!advance&&matchMedia('(max-width:690px)').matches)el('narrative').scrollIntoView({block:'nearest'});
}
function home(){
  if(!ready)return;treeHistory=[];resumePoint=null;caseBookmark=null;transition({kind:'tree',id:model.root,fraction:0},{push:false,resetDir:true});
}
function back(){
  const old=treeHistory.pop();
  if(old){transition(old.state,{push:false,pose:old.camera});if(old.state.kind!=='tree')resumePoint=null;return;}
  const up=nodes.get(currentId())?.parent;if(up)enter(up);else home();
}
function startLesson(key,step=0,fromCase=false){
  if(!lessons.has(key))return;
  caseBookmark=fromCase?snapshot():null;
  const same=state.kind==='lesson';resumePoint=null;
  const parameters=lessons.get(key).core?parametersFor(key,step):{};
  transition({kind:'lesson',lesson:key,step,...parameters},{push:!same,resetDir:true});
}
function openFilm(key=model.caseStudy.id){
  resumePoint=null;
  transition({kind:'film',course:key,id:model.root,time:0});
}
function gotoStep(i,advance=false){
  if(i<0||i>=lessons.get(state.lesson).steps.length)return;
  if(inCase()){
    const saved={...state.caseParameters,[state.step]:{variant:state.variant,value:state.value}};
    transition({...state,step:i,caseParameters:saved,...(saved[i]||parametersFor(state.lesson,i))},{push:false,advance});
  }else transition({...state,step:i},{push:false,advance});
}
function pauseTour(){
  playing=false;clearTimeout(timer);view?.tourSignal(null);
  el('tour-play').textContent='播放讲解';el('tour-play').setAttribute('aria-pressed','false');
}
function narrative(){
  const panel=el('narrative');panel.hidden=state.kind!=='lesson';
  if(panel.hidden)return;
  const lesson=lessons.get(state.lesson),step=currentStep(),last=state.step===lesson.steps.length-1;
  el('scene-count').textContent=(state.step+1)+' / '+lesson.steps.length;
  el('scene-name').textContent=step.label;
  el('scene-text').textContent=step.scene||step.role;
  el('tour-prev').disabled=state.step===0;el('tour-next').disabled=last;
  el('tour-progress').max=lesson.steps.length;el('tour-progress').value=state.step+1;
  el('tour-play').textContent=playing?'暂停讲解':last?'重新播放':'播放讲解';
  el('tour-play').setAttribute('aria-pressed',String(playing));
  clearTimeout(timer);
  if(playing){
    view.tourSignal(step.id,lesson.steps[state.step-1]?.id,isCore()?overlays.motionPaths:[]);
    const duration=Math.max(5200,Math.min(14000,el('scene-text').textContent.length*220));
    timer=setTimeout(()=>{if(last){pauseTour();narrative();}else gotoStep(state.step+1,true);},duration);
  }
  el('view-tip').textContent=viewHint();
}
function toggleTour(){
  if(state.kind!=='lesson')return;
  if(playing){pauseTour();narrative();return;}
  playing=true;
  if(state.step===lessons.get(state.lesson).steps.length-1)gotoStep(0,true);else narrative();
}
function shiftStep(delta){
  gotoStep(state.step+delta);
}
function enter(id){
  if(!nodes.has(id))return;
  const fromFilm=state.kind==='film';
  if(state.kind!=='tree'){
    resumePoint=snapshot();
    if(fromFilm){resumePoint.wasPlaying=film.running;film.pause();}
  }
  if(id===model.root&&state.kind!=='lesson'){transition({kind:'tree',id,fraction:1});return;}
  transition({kind:'tree',id,fraction:nodes.get(id).children.length?1:0});
}
function resume(){
  if(!resumePoint)return;const prev=resumePoint;resumePoint=null;
  const i=treeHistory.findLastIndex(s=>s.state.kind===prev.state.kind&&s.state.lesson===prev.state.lesson&&s.state.step===prev.state.step&&s.state.course===prev.state.course&&s.state.time===prev.state.time);
  if(i>=0)treeHistory=treeHistory.slice(0,i);
  transition(prev.state,{push:false,pose:prev.camera});
  if(prev.state.kind==='film'){
    if(prev.wasPlaying&&!document.hidden)film.toggle();
    el('film-play').focus({preventScroll:true});
  }
}
function changeOpen(fraction){
  if(state.kind!=='tree'||!nodes.get(state.id).children.length)return;
  const n=Math.max(0,Math.min(1,fraction));
  transition({...state,shot:null,fraction:n},{push:Math.abs(state.fraction-n)>.98});
}
function pick(id){
  if(!ready||state.kind==='film')return;
  if(state.kind==='lesson'){
    const steps=lessons.get(state.lesson).steps;
    if(isCore()){
      const active=currentStep(),match=[active.id,...active.related].find(k=>view.descendant(id,k));
      if(match){enter(match);return;}
    }
    const i=steps.findIndex(s=>s.id===id);
    if(i>=0&&i!==state.step){gotoStep(i);return;}
    const step=currentStep();
    if(id===step.id||view.descendant(id,step.id)){enter(step.id);return;}
    const nearest=steps.map((s,i)=>({id:s.id,i,depth:trail(s.id).length})).filter(s=>view.descendant(id,s.id)).sort((a,b)=>b.depth-a.depth)[0];
    if(nearest){gotoStep(nearest.i);return;}
    return;
  }
  const record=nodes.get(state.id);
  if(!record.children.length)return;
  if(state.shot==='twin'){
    enter(['apboard','mcu',plate].find(root=>view.descendant(id,root))||id);return;
  }
  if(state.shot in deckCameras){
    const branch=trail(id).reverse().find(n=>skateboard.includes(n.id)||['frontdu','reardu','frontinv','rearinv','frontmotor','rearmotor','wheelFR','wheelFL','wheelRR','wheelRL','frontcarrier'].includes(n.id));
    enter(branch?.id||id);return;
  }
  if(['lamp','wheel','tail'].includes(state.shot)){
    const assembly=trail(id).reverse().find(n=>['lf','rf','lr','rr','wheelFR','wheelFL','wheelRR','wheelRL','brFR','brRR','brFL','brRL','closures','glass','outer'].includes(n.id));
    if(assembly){enter(assembly.id);return;}
  }
  if(state.fraction<.03){changeOpen(1);return;}
  const child=trail(id).find(n=>n.parent===state.id);if(child)enter(child.id);
}
function viewSpec(defaultDirection){
  if(state.kind==='lesson'){
    const l=lessons.get(state.lesson),step=currentStep(),overview=state.lesson==='overview';
    if(l.core)return {overview:false,fraction:0,highlight:step.id,defaultDirection,
      ...overlayScope(moduleId(),moduleStage(),step,state),labels:[{id:step.id,label:nodes.get(step.id).label}]};
    return {include:overview?[model.root]:model.traces[state.lesson],overview,explode:overview?model.root:null,
      fraction:overview?1:0,highlight:step.id,focus:step.id,defaultDirection,
      labels:[{id:step.id,label:(state.step+1)+' · '+step.label}]};
  }
  const n=nodes.get(state.id),overview=n.id===model.root;
  if(state.shot==='twin')return {
    include:['apboard',plate,'mcu'],shot:'twin',overview:false,explode:'computer',fraction:1,defaultDirection,
    labels:[{id:'apboard',label:'智驾计算板'},{id:plate,label:'液冷板'},{id:'mcu',label:'信息娱乐板'}]
  };
  const ids=state.fraction>.24?n.children:[];
  return {include:state.shot in deckCameras?skateboard:[n.id],shot:state.shot,overview,explode:n.id,fraction:state.fraction,defaultDirection,
    direction:n.id==='computer'?[1,.24,.15]:state.fraction&&/^ape-soc-[ab]$/.test(n.id)?[.67,.33,1]:n.electronics?.view,
    labels:n.id==='computer'?ids.filter(id=>['mcu','apboard','housing','computer_if'].includes(id)).map(id=>({id,label:({mcu:'信息娱乐板',apboard:'智驾计算板',housing:'机箱与冷板',computer_if:'接口总成'})[id]})):
      ids.length<=12?ids.map(id=>({id,label:nodes.get(id).label})):[]};
}
function row(id,text,action,{idx='',sub='',tail='',active=false,domain='',key=''}={}){
  const b=button('',action,'nav-row'+(active?' active':''));b.dataset.target=key||id;
  if(domain){const d=make('span','','sys-rule');d.style.backgroundColor=colors[domain];b.append(d);}
  if(idx)b.append(make('span',idx,'idx'));else if(!domain)b.append(make('span','','bullet'));
  const main=make('span',text,'row-main');if(sub){if(mode==='core'||mode==='lesson')b.title=sub;else main.append(make('small',sub));}b.append(main);
  if(tail)b.append(make('span',tail,'tail'));return b;
}
function addList(host,rows){const list=make('div','','nav-list');list.append(...rows);host.append(list);}
function showLessonMenu(kind){
  navigation++;pauseTour();el('progress').hidden=true;
  view.film?.pause();
  mode=kind;lessonMenu=true;resetSearch();navRender();
  if(matchMedia('(max-width:960px)').matches){window.scrollTo(0,0);el('collapseList').focus({preventScroll:true});}
}
function navRender(){
  document.body.dataset.catalog=String(lessonMenu);
  document.body.dataset.mode=mode;
  for(const tab of ['tree','lesson','core'])el('mode-'+tab).setAttribute('aria-pressed',mode===tab);
  const host=el('navigation');host.replaceChildren();
  el('nav-title').textContent=mode==='core'?'智驾专题':mode==='lesson'?'整车工况':'装配目录';
  if(query){
    const s=normalize(query),a=model.nodes.filter(n=>normalize([n.label,n.id,n.english||'',n.pn||'',n.ref||''].join(' ')).includes(s));
    a.sort((a,b)=>(a.type==='part')-(b.type==='part')||a.label.length-b.label.length);
    el('nav-count').textContent=a.length+' 项';
    if(!a.length)host.append(make('p','没有找到匹配部件','nav-caption'));
    addList(host,a.slice(0,70).map(n=>row(n.id,n.label,()=>enter(n.id),{sub:n.pn||nodes.get(n.parent)?.label||'',tail:n.type==='part'?'零件':'总成'})));
    if(a.length>70)host.append(make('p','显示前 70 项，可继续输入缩小范围。','nav-caption'));return;
  }
  if(mode==='lesson'||mode==='core'){
    const classroom=mode==='core';
    el('nav-count').textContent=Object.keys(classroom?topics:routes).length+(classroom?' 个专题':' 个工况');
    if(state.kind==='lesson'&&!lessonMenu&&classroom===isCore()){
      const l=lessons.get(state.lesson);
      host.append(button(classroom?'全部智驾专题':'全部讲解路线',()=>showLessonMenu(mode),'nav-back'));
      host.append(make('p',l.title,'nav-caption'));
      addList(host,l.steps.map((s,i)=>row(s.id,s.label,()=>gotoStep(i),
        {idx:String(i+1).padStart(2,'0'),active:i===state.step,key:classroom?'core-step-'+i:'step-'+s.id})));
    }else if(classroom){
      addList(host,[row(model.caseStudy.id,'弯道切入与跟车减速',()=>openFilm(),{
        idx:'▶',active:state.course===model.caseStudy.id||inCase()})]);
      let number=0;
      for(const group of topicGroups){
        const section=make('section','','topic-group');
        section.append(make('h3',group.title));
        addList(section,group.lessons.map(topic=>row(topic.id,topic.title,()=>openFilm(topic.id),{
          idx:String(++number).padStart(2,'0'),sub:topic.question,
          active:state.course===topic.id||state.lesson===topic.id})));
        host.append(section);
      }
      const board=make('a','车载电脑与芯片封装  →','chip-link');board.href='./#computer';board.dataset.route='';
      const chips=make('a','控制器与芯片索引  ↗','chip-link');chips.href='chips.html';host.append(board,chips);
    }else{
      host.append(make('p','动力、转向、制动与热管理','course-intro'));
      addList(host,Object.entries(routes).map(([id,[tail,sub]],i)=>row(id,lessons.get(id).title,()=>openFilm(id),
        {idx:String(i+1).padStart(2,'0'),sub,active:id===(state.course||state.lesson)})));
    }
    return;
  }
  const id=state.kind==='tree'?state.id:model.root,n=nodes.get(id);
  el('nav-count').textContent=id===model.root?model.domainOrder.length+' 个功能域':n.children.length+' 个下级';
  if(id!==model.root){
    host.append(button('上一级装配',()=>{const parent=nodes.get(id).parent;enter(parent||model.root);},'nav-back'));
    host.append(make('p',n.label,'nav-caption'));
  }
  if(!n.children.length){const p=nodes.get(n.parent);host.append(make('p','同一装配内的零件','nav-caption'));
    addList(host,p.children.map(cid=>row(cid,nodes.get(cid).label,()=>enter(cid),{active:cid===id})));return;}
  addList(host,n.children.map((cid,i)=>{
    const c=nodes.get(cid),dom=id===model.root?cid:'';
    return row(cid,c.label,()=>enter(cid),{idx:dom?String(i+1).padStart(2,'0'):'',domain:dom,tail:c.type==='assembly'?String(c.count):''});
  }));
}
function breadcrumb(){
  const host=el('crumbs');host.replaceChildren();
  if(state.kind==='lesson'){host.append(button(isCore()?'智驾专题':'讲解路线',()=>showLessonMenu(isCore()?'core':'lesson')),make('span','/'),make('span',lessons.get(state.lesson).title));return;}
  const chain=trail(state.id);
  const parts=chain.length>4?[chain[0],null,...chain.slice(-3)]:chain;
  for(const [i,n] of parts.entries()){
    if(i)host.append(make('span','/'));
    if(!n){host.append(make('span','…'));continue;}
    const text=n.id===model.root?'整车':n.label;
    host.append(i===parts.length-1?make('span',text):button(text,()=>enter(n.id)));
  }
}
function external(host,url,label){
  if(!url?.startsWith('https://'))return;
  const a=make('a',label);a.href=url;a.target='_blank';a.rel='noopener';host.append(a);
}
function detail(){
  const courseDetails=el('core-detail');courseDetails.replaceChildren();courseDetails.hidden=!isCore();
  const record=nodes.get(currentId()),isCourse=state.kind==='lesson',base=record.id===model.root;
  const teaching=isCourse?currentStep():notes.notes[record.id]||notes.domains[record.id];
  el('heading').textContent=isCourse?lessons.get(state.lesson).title:base?'Model 3 焕新版':record.label;
  el('view-mode').textContent=isCore()?'智驾课堂':isCourse?'讲解视图':base&&state.fraction<.02?'装配视图':record.type==='part'?'零件视图':state.fraction>.02?'爆炸视图':'装配视图';
  el('subtitle').textContent=isCourse?lessons.get(state.lesson).summary:base?'2024 · 双电机全轮驱动 · 五大功能域':record.english||nodes.get(record.parent)?.label||'';
  el('detail-kind').textContent=isCourse?('步骤 '+String(state.step+1).padStart(2,'0')+' / '+lessons.get(state.lesson).steps.length):base?'整车':record.type==='part'?'零件':'总成';
  el('detail-title').textContent=isCourse?currentStep().label:base?'整车装配':record.label;
  el('detail-copy').textContent=inCase()?currentStep().scene:((!isCourse&&record.electronics?record.description:null)||teaching?.role||(base?(state.fraction>.01?'点选功能域的标注或实体可查看下级装配。':'点击车身展开五大功能域，逐级查看总成、零件与接口。'):record.description||record.evidence||('本层包含 '+record.children.length+' 个直属装配与零件。')));
  const io=el('io');io.replaceChildren();
  for(const [label,v] of [['输入',teaching?.input],['输出',teaching?.output]])if(v){const div=make('div');div.append(make('dt',label),make('dd',v));io.append(div);}
  const ev=el('evidence');ev.replaceChildren();
  if(isCore()){
    const lesson=lessons.get(state.lesson),kind=make('span',evidenceNames[teaching.evidence],'core-proof');
    kind.dataset.evidence=teaching.evidence;courseDetails.append(kind);
    if(inCase())courseDetails.append(make('span',teaching.role,'core-locator'));
    const related=make('div','','core-related');
    [teaching.id,...teaching.related].forEach(id=>related.append(button(nodes.get(id).label,()=>enter(id))));
    courseDetails.append(related);
    if(teaching.boundary)courseDetails.append(make('p',teaching.boundary,'core-locator'));
    const reflection=make('details','','core-recap');
    reflection.append(make('summary',lesson.question),make('p',lesson.check));courseDetails.append(reflection);
    for(const key of teaching.sources){const src=core.sources[key];external(ev,src.url,src.title);}
  }
  if(base)ev.append(make('span',model.assemblies.toLocaleString()+' 个装配节点'),make('span',model.parts.toLocaleString()+' 个实体'));
  else if(record.pn)ev.append(make('span',record.pn));else if(!isCourse&&record.type==='assembly')ev.append(make('span',record.count+' 个实体'));
  if(record.installationSlot)ev.append(make('span','维修图位置 · '+record.installationSlot));
  if(record.electronics&&!isCore()){
    ev.append(make('span',record.electronics.level,'core-proof'));
    for(const key of record.electronics.sources){const [title,url]=model.electronicsSources[key];external(ev,url,title);}
    const guide=make('a','车载芯片资料页');guide.href='chips.html';ev.append(guide);
  }
  if(!base&&!isCore()&&!record.electronics){external(ev,record.cnUrl||record.url,'查看资料');external(ev,record.faceUrl,'线束侧端面图');external(ev,record.figureUrl||record.locationUrl,'原厂安装图');}
  if(record.handbook?.length&&!isCore()){
    const box=make('details','','handbook-note');box.append(make('summary','原厂图解对照'));
    for(const e of record.handbook){box.append(make('p',e.fact));if(e.geometry)box.append(make('p',e.geometry));external(box,e.figureUrl||e.url,'查看对应原厂图');}
    ev.append(box);
  }
  if (!isCourse && record.links?.length) {
    const box=make('details','','handbook-note');
    box.dataset.assemblyLinks='';
    box.append(make('summary','关联接口与总成（'+record.links.length+'）'));
    const links=make('div','','core-related');
    for (const [id,label] of record.links) links.append(button(label,()=>enter(id)));
    box.append(links);
    ev.append(box);
  }
  if (base || model.domainOrder.includes(record.id)) external(ev,model.classification.source,'博世功能域划分依据');
  if(model.domainOrder.includes(record.id)){
    const a=make('a','查看本域图册');a.href='atlas.html?domain='+encodeURIComponent(record.id);ev.append(a);
  }
  const a=el('actions');a.replaceChildren();
  if(isCourse){
    const l=lessons.get(state.lesson);
    const pre=button('上一步',()=>shiftStep(-1));pre.disabled=state.step===0;
    const order=Object.keys(isCore()?topics:routes);
    const following=inCase()?null:lessons.get(order[order.indexOf(l.id)+1]);
    const ended=state.step===l.steps.length-1;
    const next=button(ended?(following?'进入下一专题':'完成讲解'):'下一步',()=>ended?(following?openFilm(following.id):home()):shiftStep(1),'primary');
    a.append(pre,next,button('拆开此对象',()=>enter(record.id)));
    a.append(button('返回连续演示',()=>{
      const previous=treeHistory.findLast(p=>p.state.kind==='film'&&p.state.course===l.id);
      if(previous)transition(previous.state,{push:false});else openFilm(l.id);
    }));
    if(inCase())a.append(button('深入本环节专题',()=>startLesson(moduleId(),moduleStage(),true)));
    else if(caseBookmark)a.append(button('返回弯道切入案例',()=>{
      const point=caseBookmark;caseBookmark=null;transition(point.state,{push:false,pose:point.camera});
    }));
    return;
  }
  if(base&&state.shot){
    const [name,copy]=assemblyShots[state.shot];
    el('detail-title').textContent=name;el('detail-copy').textContent=copy;
    el('view-mode').textContent=state.shot in deckCameras?'底盘视图':'外观视图';
  }
  if(record.id==='computer'){
    const twin=state.shot==='twin';
    if(twin){
      el('detail-title').textContent='双板与冷板';el('view-mode').textContent='双板对照';
      el('detail-copy').textContent='两块计算板的器件面朝向中央液冷板。点选任一板件，查看芯片、连接器和封装。';
    }
    a.append(button(twin?'展开完整总成':'双板与冷板',()=>transition({...state,fraction:1,shot:twin?null:'twin'}),twin?'primary':''));
  }
  if(record.children.length)a.append(button(state.fraction>.01?'合拢本层':base?'展开五大功能域':'展开本层',()=>changeOpen(state.fraction>.01?0:1),'primary'));
  if(resumePoint?.state.kind==='lesson')a.append(button('返回讲解步骤',resume,'primary'));
  if(!base||state.fraction>.01)a.append(button('返回上一步',back));
  if(['steer','rackassy','rack','epas','column','steerwheel'].includes(record.id)){
    const variant=make('a','前轴线控转向模型 ↗');variant.href='sbw.html';
    variant.target='_blank';variant.rel='noopener';a.append(variant);
  }
  if(base&&!state.fraction)a.append(button('开始系统讲解',()=>openFilm('overview')),button('弯道切入',()=>openFilm()));
  if(record.children.length&&(!base||state.fraction>.01)&&state.shot!=='twin'){
    const lab=make('label','展开间距','range'),slider=make('input');slider.type='range';slider.min='0';slider.max='100';
    slider.setAttribute('aria-label','展开间距');slider.value=String(Math.round(state.fraction*100));
    slider.addEventListener('input',()=>{state.fraction=Number(slider.value)/100;el('studio-camera').hidden=!(state.id===model.root&&!state.fraction);view.setView(viewSpec(false),null,true);});
    slider.addEventListener('change',()=>{detail();routeChanged();el('view-mode').textContent=state.fraction>.01?'爆炸视图':'装配视图';});
    lab.append(slider);a.append(lab);
  }
}
function syncLegend(){
  const host=el('overlay-legend');host.hidden=!isCore()||!labelsOn;host.replaceChildren();
  if(host.hidden)return;
  for(const item of overlayLegend(moduleId(),moduleStage(),state)){
    const name=make('span'),sample=make('i','',item.style);
    sample.style.setProperty('--sample',item.color);name.append(sample,document.createTextNode(item.label));host.append(name);
  }
}
function viewHint(){
  if(playing)return isCore()&&overlays.motionPaths.length?'青色光点沿当前教学路径移动':'青色光点指示本幕讲解对象';
  if(!isCore())return state.kind==='lesson'?'点当前对象进入局部拆解 · 拖动旋转':'单击拆解 · 拖动旋转 · 滚轮缩放';
  const module=moduleId();
  if(['prediction','longitudinal','ego'].includes(module)||module==='lateral'&&![1,2].includes(moduleStage()))return '三维路程按教学比例绘制 · 数值见实验';
  if(['vision','perception'].includes(module))return '视野与观测按教学比例绘制 · 虚线含义见图例';
  return '彩色叠加表示教学关系 · 点选实体可拆解';
}
function render(resetDir=false,pose=null,immediate=false){
  const backToFilm=el('film-return');
  backToFilm.hidden=state.kind!=='tree'||resumePoint?.state.kind!=='film';
  if(!backToFilm.hidden){
    const action=resumePoint.wasPlaying?'继续讲解':'返回暂停处';
    const title=resumePoint.state.course===model.caseStudy.id?'弯道切入':lessons.get(resumePoint.state.course).title;
    backToFilm.textContent='‹  '+action+' · '+title+'  '+resumePoint.state.time.toFixed(1)+' s';
  }
  const classroom=isCore();
  const drive=state.kind==='film';
  el('studio-camera').hidden=!(state.kind==='tree'&&state.id===model.root&&!state.fraction);
  for(const id of ['film-controls','film-inset','film-callout','film-data','road-region','cutaway'])el(id).hidden=!drive;
  document.body.dataset.classroom=String(classroom);
  document.body.dataset.state=state.kind;document.body.dataset.node=currentId();
  el('adas-lab').hidden=!classroom;
  el('core-stage-line').hidden=!classroom;
  if(classroom){
    const length=lessons.get(state.lesson).steps.length;
    el('core-stage-line').firstElementChild.textContent=(state.step+1)+' / '+length+'　'+currentStep().label;
    el('core-prev').disabled=state.step===0;el('core-next').disabled=state.step+1===length;
  }
  overlays.clear();
  if(drive){
    el('sbw-alt').hidden=!['lateral','turn'].includes(state.course);
    el('narrative').hidden=true;el('overlay-legend').hidden=true;
    el('crumbs').replaceChildren(button(mode==='core'?'智驾课堂':'系统演示',()=>showLessonMenu(mode)));
    el('heading').textContent=state.course===model.caseStudy.id?'弯道切入与跟车减速':lessons.get(state.course).title;
    const topic=topics[state.course],advance=el('film-next');
    advance.hidden=!topic&&state.course!==model.caseStudy.id;
    if(state.course===model.caseStudy.id){
      advance.textContent='下一节 · 摄像头观测';
      advance.onclick=()=>openFilm('vision');
    }
    if(topic){
      const order=Object.keys(topics),next=topics[order[order.indexOf(topic.id)+1]];
      advance.textContent=next?'下一专题 · '+next.title:'返回专题目录';
      advance.onclick=()=>next?openFilm(next.id):showLessonMenu('core');
    }
    el('view-mode').textContent=state.course===model.caseStudy.id?'综合工况':topic?'专题 '+String(Object.keys(topics).indexOf(state.course)+1).padStart(2,'0'):'系统演示';
    el('view-tip').textContent='青色为观测，黄色为转向请求，红色为制动请求';
    navRender();view.resize();view.controls.enabled=false;
    film??=new CutinFilm(view,enter);
    film.open(state.time||0,!state.paused&&!document.hidden&&!matchMedia('(prefers-reduced-motion:reduce)').matches,state.course);
    if(matchMedia('(max-width:960px)').matches)window.scrollTo(0,0);
    return;
  }
  breadcrumb();navRender();detail();syncLegend();
  if(classroom)lab.render(moduleId(),moduleStage(),state);
  const scope=viewSpec(resetDir);
  if(classroom)scope.frameBounds=overlays.show(moduleId(),moduleStage(),state,currentStep());
  view.resize();view.setView(scope,pose,immediate);narrative();
  if(state.kind==='lesson')el('subtitle').textContent=isCore()?lessons.get(moduleId()).detailTitle:routes[state.lesson][1];
  el('view-tip').textContent=viewHint();
  el('announce').textContent=el('detail-title').textContent;
}
async function boot(){
    const data=await catalogue();
    ({model,notes,core}=data);
    const studio=openStudio(data);
    nodes=new Map(model.nodes.map(n=>[n.id,n]));
    el('classroom-scope').textContent=core.scope;
    const overview={id:'overview',title:'博世五大功能域',summary:'按整车功能域依次讲解职责、输入和输出。',steps:model.domainOrder.map(id=>({id,label:nodes.get(id).label,...notes.domains[id]}))};
    lessons=new Map([overview,...notes.lessons].map(l=>[l.id,{...l,title:lessonNames[l.id]||l.title}]));
    for(const lesson of core.lessons)lessons.set(lesson.id,{...lesson,detailTitle:lesson.title,title:topics[lesson.id].title,core:true});
    lessons.set(model.caseStudy.id,{...model.caseStudy,core:true});
    view=new VehicleView(el('model-canvas'),el('labels'),model,pick,studio);
    overlays=new AdasOverlays(view);
    lab=new AdasLab(el('adas-lab'),({variant,value})=>{
      if(!isCore())return;
      Object.assign(state,{variant,value});syncLegend();
      const scope=viewSpec(false),old=view.scope,previousBounds=old.frameBounds;
      scope.frameBounds=overlays.show(moduleId(),moduleStage(),state,currentStep());
      if(scope.include.join('|')!==old.include.join('|'))view.setView(scope,view.snapshot(),true);
      else old.frameBounds=scope.frameBounds;
      view.accommodateOverlay(previousBounds,scope.frameBounds);
      if(playing)view.tourSignal(currentStep().id,lessons.get(state.lesson).steps[state.step-1]?.id,overlays.motionPaths);
      view.dirty=true;
    });
    view.suspended=document.documentElement.dataset.screen!=='model';
    ready=true;
}
export function suspend(){
    routeTicket++;navigation++;pauseTour();
    if(view){view.suspended=true;view.film?.pause();}
}
function start(){
    return initializing??=boot().catch(error=>{initializing=null;throw error;});
}
let filmPreparation;
function primeFilm(key){
    if(filmPreparation)return filmPreparation;
    if(film)return;
    film=new CutinFilm(view,enter);
    filmPreparation=film.prime(key).finally(()=>{filmPreparation=null;});
    return filmPreparation;
}
export async function warm(){
    await Promise.all([start(),packet('road')]);
    if(document.documentElement.dataset.screen!=='home')return;
    await view.bank.ensure({kind:'film',course:model.caseStudy.id});
    if(document.documentElement.dataset.screen==='home'&&!navigator.connection?.saveData){
      // Fetch the five-domain overview only after first paint and common car assets.
      packet('systems').catch(()=>{});
    }
    if(document.documentElement.dataset.screen==='home'&&!document.body.dataset.state)await primeFilm(model.caseStudy.id);
}
export async function navigate(initial){
    const token=++routeTicket;
    if(!ready)await start();
    if(token!==routeTicket||document.documentElement.dataset.screen!=='model')return;
    view.suspended=false;view.resize();view.dirty=true;
    treeHistory=[];resumePoint=caseBookmark=null;lessonMenu=false;
    document.body.dataset.catalog='false';
    const lesson=initial.get('lesson'),preset=initial.get('shot');
    // Existing bookmarks now open the matching assembly in the disassembly tree.
    const formerViews=new Map([['subframe','carrierharness'],['computer','computer'],['driver-camera','forward'],
      ['driver-steering','rackassy'],['driver-brake','brFL']]);
    const node=initial.get('node')||(initial.get('view')==='service'&&formerViews.get(initial.get('diagram')));
    if(lesson&&lessons.has(lesson)&&!initial.has('step'))openFilm(lesson);
    else if(lesson&&lessons.has(lesson))startLesson(lesson,Math.max(0,Math.min(lessons.get(lesson).steps.length-1,parseInt(initial.get('step'),10)-1||0)));
    else if(initial.get('case')==='cutin'&&!initial.has('stage'))openFilm();
    else if(initial.get('case')==='cutin')startLesson(model.caseStudy.id,Math.max(0,Math.min(model.caseStudy.steps.length-1,parseInt(initial.get('stage'),10)-1||0)));
    else if(initial.get('view')==='classroom')openFilm();
    else if(initial.get('view')==='adas')openFilm(core.lessons[0].id);
    else if(node&&nodes.has(node)){
      const fraction=initial.get('assembled')==='1'||!nodes.get(node).children.length?0:1;
      const shot=node==='computer'&&preset==='twin'&&fraction?'twin':null;
      transition({kind:'tree',id:node,fraction,shot},{push:false,resetDir:true});
    }else if(Object.hasOwn(assemblyShots,preset)){
      transition({kind:'tree',id:model.root,fraction:0,shot:preset},{push:false,resetDir:true});
    }else home();
    if(initial.get('qa')==='1'&&!window.highlandQA)Object.defineProperty(window,'highlandQA',{value:{view,nodes,overlays,core,getState:()=>({...state}),enter,pick,home,back,resume,startLesson,shiftStep}});
}
el('home').onclick=home;
el('film-play').onclick=()=>film?.toggle();
el('sbw-alt').onclick=()=>film?.pause();
el('film-return').onclick=resume;
el('film-seek').oninput=e=>{if(!film)return;const time=Number(e.target.value);film.pause();film.seek(time);};
el('film-study').onclick=()=>startLesson(state.course);
el('tour-play').onclick=toggleTour;
el('tour-prev').onclick=()=>shiftStep(-1);el('tour-next').onclick=()=>shiftStep(1);
document.addEventListener('visibilitychange',()=>{if(document.hidden){view?.film?.pause();if(playing){pauseTour();narrative();}}});
el('core-prev').onclick=()=>shiftStep(-1);el('core-next').onclick=()=>shiftStep(1);
el('search').oninput=e=>{if(ready){query=e.target.value.trim();navRender();}};
el('search').onkeydown=e=>{if(e.key==='Enter'&&query)el('navigation').querySelector('.nav-row')?.click();};
el('studio-camera').onclick=e=>{
  const preset=e.target.dataset.pose;
  if(preset&&preset!==(state.shot||'hero')){
    transition({...state,shot:preset==='hero'?null:preset},{push:false,resetDir:true});
  }
};
el('fit').onclick=()=>view?.fit();
el('tags').onclick=()=>{labelsOn=!labelsOn;el('tags').setAttribute('aria-pressed',labelsOn);if(view){view.labelsOn=labelsOn;el('labels').hidden=!labelsOn;syncLegend();view.dirty=true;}};
el('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{el('announce').textContent='当前浏览器未提供全屏';}};
document.addEventListener('keydown',e=>{
  if(!ready||view.suspended||e.target.matches('input,textarea,select')||el('about').open||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='Escape'&&lessonMenu){el('collapseList').click();return;}
  if(e.key==='Escape'){if(resumePoint)resume();else back();e.preventDefault();}
  if(state.kind==='lesson'&&['ArrowRight','ArrowLeft'].includes(e.key)){shiftStep(e.key==='ArrowRight'?1:-1);e.preventDefault();}
});
el('courseList').onclick=()=>showLessonMenu(mode);
el('collapseList').onclick=()=>{lessonMenu=false;navRender();view.resize();el('courseList').focus({preventScroll:true});};
