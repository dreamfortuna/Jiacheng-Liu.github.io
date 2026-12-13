const $=id=>document.getElementById(id);
const cover=$('product-shot'),list=$('shot-list'),film=$('cinema'),movie=film.querySelector('video');
const shots=[
 ['hero','整车','Model 3','整车与五大功能域','从摄像头捕捉邻车，到转向器和制动钳响应。','进入智驾课堂','./?case=cutin','HIGHLAND'],
 ['lamp','前灯','前照灯','光源与配光','日间行车灯沿灯腔外缘延伸，投射透镜位于下方。','拆解前灯','./?node=lf','lf'],
 ['wheel','车轮','车轮','轮端与制动','从轮辋向内，观察制动钳、制动盘与轮速传感器。','制动工况','./?lesson=brake','wheelFL'],
 ['tail','车尾','车身','车身与舒适域','沿后风挡和行李厢盖，辨认覆盖件与灯组的装配边界。','拆解车身','./?node=body','body'],
 ['chassis','底盘','底盘','动力电池与前后桥','动力电池位于两轴之间。前后电驱分别向左右车轮传递扭矩。','查看线束','#drive','ch'],
 ['axle','电驱','电驱总成','逆变器、电机与半轴','从电池输出直流电，到电机输出扭矩，再到车轮加速。','查看电驱接口','#drive','rearinv'],
 ['board','计算板','智驾计算板','双处理器与存储','两颗处理器分布在智驾板两侧，周围是存储器与供电器件。','双板对照','#computer','apboard'],
 ['chip','芯片','芯片封装','从顶盖到焊球','观察裸片的散热路径，以及封装基板与电路板之间的电连接。','拆解芯片','#chip-detail','ape-soc-a']
];
const media=(s,variant='')=>window.modelFiles['media/'+s+variant]||'media/'+s+variant+'.webp';
const number=n=>String(n).padStart(2,'0');
const icons=shots.map(([key,label],i)=>{
  const button=document.createElement('button');
  button.innerHTML='<img width="328" height="184" alt="" decoding="async" loading="lazy" fetchpriority="low" src="'+(window.modelThumbnails[key]||media(key,'-tile'))+'"><span>'+label+'<b>'+number(i+1)+'</b></span>';
  button.onclick=()=>choose(i);list.append(button);return button;
});
let index=0,src='',focus;
export function ensureFocus(){return focus??=import('./focus.js');}
const visibility=new IntersectionObserver(entries=>{
  if(entries.some(e=>e.isIntersecting)){ensureFocus();visibility.disconnect();}
},{rootMargin:'180px 0px'});
visibility.observe($('drive'));
function refresh(){
  const area=cover.parentElement;
  if(!area.clientWidth)return;
  const portrait=!index&&area.clientWidth/area.clientHeight<.98;
  const url=portrait?media('portrait'):media(shots[index][0],innerWidth<=660?'-sm':'');
  if(src===url)return;
  const first=!src;src=url;
  area.classList.toggle('vertical',portrait);area.classList.toggle('closeUp',index!==0);
  area.style.setProperty('--glow','url('+(window.modelThumbnails[shots[index][0]]||media(shots[index][0],'-tile'))+')');
  if(first&&(!cover.complete||!cover.naturalWidth)){
    const image=window.modelThumbnails[portrait?'portrait':'hero'];
    cover.style.backgroundImage='url('+image+')';
    cover.addEventListener('load',()=>{cover.style.backgroundImage='';},{once:true});
  }
  if(first)performance.mark('first:home');
  if(cover.getAttribute('src')!==url)cover.src=url;
  cover.alt=shots[index][3]+' · 2024 Model 3 焕新版';
  if(!first&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&cover.animate)cover.animate([{opacity:.42,transform:'scale(1.018)'},{opacity:1,transform:'scale(1)'}],{duration:560,easing:'ease-out'});
}
function choose(i){
  index=(i+shots.length)%shots.length;
  const [,label,title,caption,copy,action,url,node]=shots[index];
  $('product-title').textContent=title;
  $('product-title').parentElement.querySelector('small').hidden=index!==0;
  $('product-title').parentElement.classList.toggle('chinese',index!==0);
  $('product-tag').textContent=index===0?'2024　/　双电机全轮驱动':'2024　/　MODEL 3 焕新版';
  $('focus-title').textContent=caption;$('focus-description').textContent=copy;
  $('focus-link').querySelector('span').textContent=action;$('focus-link').href=url;
  $('focus-link').toggleAttribute('data-route',!url.startsWith('#'));
  $('watch').hidden=index!==0||!movie;
  $('explore-model').hidden=index===0;
  $('explore-model').href=index<=5?'./?view=tree&shot='+shots[index][0]:'./?node='+node+(index===6?'&assembled=1':'');
  $('explore-model').textContent=index===1||index===3?'整车拆解 ↗':'三维拆解 ↗';
  $('shot-index').textContent=number(index+1);
  icons.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===index)));
  const tile=icons[index],x=tile.offsetLeft-list.offsetLeft;
  if(x<list.scrollLeft||x+tile.offsetWidth>list.scrollLeft+list.clientWidth){
    list.scrollTo({left:x+(tile.offsetWidth-list.clientWidth)/2,behavior:'instant'});
  }
  refresh();
}
new ResizeObserver(refresh).observe(cover.parentElement);
$('prev').onclick=()=>choose(index-1);
$('next').onclick=()=>choose(index+1);
choose(0);
let start;
const region=cover.parentElement;
region.addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null},{passive:true});
region.addEventListener('touchend',e=>{
  if(!start)return;
  const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY;
  if(Math.abs(dx)>Math.max(44,Math.abs(dy)*1.8))choose(index+(dx<0?1:-1));
  start=null;
},{passive:true});
addEventListener('keydown',e=>{
  if(document.documentElement.dataset.screen!=='home'||document.querySelector('dialog[open]')||e.target.matches('input,textarea,select')||e.altKey||e.metaKey||e.ctrlKey||region.getBoundingClientRect().bottom<100)return;
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();choose(index+(e.key==='ArrowRight'?1:-1));}
});
$('landing').addEventListener('click',e=>{
  const a=e.target.closest('a[href^="#"]');if(!a||e.metaKey||e.shiftKey||e.ctrlKey)return;
  const dest=$(a.hash.slice(1));if(!dest)return;
  e.preventDefault();ensureFocus();
  history.pushState(null,'',a.hash);
  dest.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
});
$('watch').onclick=()=>{
  for(const v of document.querySelectorAll('#landing video'))if(v!==movie)v.pause();
  if(!movie.getAttribute('src'))movie.src='media/tour.mp4';
  film.showModal();movie.play().catch(()=>{movie.controls=true});
};
film.querySelector('.cinema-head button').onclick=()=>film.close();
film.addEventListener('close',()=>movie.pause());
const chapters=Array.from(film.querySelectorAll('[data-at]'));
for(const button of chapters)button.onclick=()=>{movie.currentTime=Number(button.dataset.at)};
movie.ontimeupdate=()=>{
  const last=chapters.filter(b=>Number(b.dataset.at)<=movie.currentTime).pop();
  for(const b of chapters)b.classList.toggle('on',last===b);
};
