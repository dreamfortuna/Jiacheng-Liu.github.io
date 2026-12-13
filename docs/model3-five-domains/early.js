// Runs before CSS parsing. Model pages fetch three independent critical items
// immediately. On the landing page the only high priority asset is the hero.
const files=window.modelFiles=__FILES__;
const params=new URLSearchParams(location.search);
const model=['case','lesson','view','node','qa'].some(k=>params.has(k));
document.documentElement.dataset.screen=model?'model':'home';
function preload(path,type){
  const link=document.createElement('link');
  link.href=path;link.rel=type?'preload':'modulepreload';
  if(type)link.as=type;
  if(type!=='image')link.crossOrigin='anonymous';
  link.fetchPriority='high';
  document.head.append(link);
}
if(model){
  preload(files.engine);
  preload(files.catalogue,'fetch');
  const node=params.get('node'),lesson=params.get('lesson'),shot=params.get('shot');
  const mech=['chassis','axle','ports'].includes(shot)||
    ['overview','drive','coolant'].includes(lesson)||params.has('step')||params.has('stage');
  if(!node||!__MECHANICAL__.includes(node.split('/')[0])||node==='HIGHLAND')preload(files.road,'fetch');
  if(mech||node&&__SYSTEMS__.includes(node.split('/')[0])||node==='HIGHLAND')preload(files.systems,'fetch');
  if(shot==='twin'||node&&__ELECTRONIC__.includes(node.split('/')[0]))preload(files.circuits,'fetch');
}else{
  const w=innerWidth,h=innerHeight;
  const min=h<=550&&w>h?550:w<=600?689:670;
  const rail=w<=600?102:w<=850?111:Math.min(146,Math.max(100,h*.14));
  const portrait=w/(Math.max(h,min)-rail)<.98;
  window.firstCover=files['media/'+(portrait?'portrait':w<=660?'hero-sm':'hero')];
  preload(window.firstCover,'image');
}
