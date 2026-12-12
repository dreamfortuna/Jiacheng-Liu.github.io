import {boardPointsData,drivePoints,chipPoints} from './projections.js';
const select=q=>document.querySelector('#landing '+q);
const all=q=>Array.from(document.querySelectorAll('#landing '+q));
const video=select('#cinema video');
const pad=n=>String(n).padStart(2,'0');
const pics=Object.fromEntries(['ports','covered','under','twin','ape','ice','chip'].map(k=>[k,'media/'+k+(innerWidth<680?'-sm':'')+'.webp']));
for(const img of all('img[data-pic]'))img.src=pics[img.dataset.pic];
for(const el of all('video[data-movie]')){
  const small=el.dataset.movie==='silicon'&&(innerWidth<800||navigator.connection?.saveData);
  if(!el.getAttribute('src'))el.src='media/'+el.dataset.movie+(small?'-mobile':'')+'.mp4';
}
const layers = [
  ['金属顶盖', '热量从硅裸片经内部导热材料传到顶盖，再由顶盖扩散到更大面积。拆开后可看到顶盖下方的硅片。'],
  ['硅裸片', '计算电路集成在这块硅片上。下方的微凸点把它与基板连接，上方的导热界面把热量传向顶盖。'],
  ['封装基板', '基板内部的多层走线把裸片上的细密触点引到下方间距更大的焊球阵列。两侧的小器件是旁路电容。'],
  ['BGA 焊球', '银色焊球落在计算板的焊盘上，形成机械固定和电连接。这里用四组规则阵列讲解信号、供电和接地连接，球位均为示意。']
];
const driveTracking = drivePoints;
// All anchors come from Blender. The animation additionally tests which cables the guard still occludes.
const railClip = select('#railClip');
const railPlay = select('#railPlay');
const railProgress = select('#railProgress');
const driveShot = select('#driveShot');
const drivePins = select('#drivePins');
const driveParts = select('#driveParts');
const switchPins = select('#togglePins');
const manual = 'https://service.tesla.com/docs/Model3/ServiceManual/2024/en-us/';
const electrical = 'https://service.tesla.com/docs/Model3/ElectricalReference/prog-233/connector/';
const guardSource = manual+'GUID-FF9CF4F4-6A87-4636-8EFA-E4DF7898C0E2.html';
const feedSource = manual+'GUID-9A75B562-BDF4-41F7-A518-073EA828F212.html';
const refData = {
  traction: ['高压供电','两根橙色电缆把动力电池和前逆变器相连。车辆加速时，逆变器将直流电转换为驱动电机的三相交流电。','前电驱高压线束', feedSource],
  logic: ['逆变器低压接口 · X093','蓝灰色线束把低压控制电路接到逆变器。对照左侧的橙色双线，可以把控制信息与驱动电能分开看。','X093 连接器',electrical+'x093/'],
  coolant: ['冷却液入口','带白色识别环的黑管连接动力总成回流软管和前逆变器。冷却液流经逆变器，带走功率器件产生的热量。','前逆变器进液管',manual+'GUID-E2BDA1E5-BE8D-4D18-90F1-B5ED6D582EC5.html'],
  oil: ['油泵支路 · X095','沿下方的细线找到油泵插头。Tesla 的 X095 表中，第 2 腔接到 X093 第 10 腔。这是同一束线里可以核对的一条连接。','X095 连接表',electrical+'x095/'],
  guard: ['中部护板','黑色长条覆盖电池包底部的电缆。移开护板，电缆仍留在原位，便于比较各条线路的走向。','中部护板',guardSource],
  bolts: ['六个紧固点','沿着护板中线可以数出六个紧固点。两侧的边缘紧固件属于电池包底部结构。','中部护板固定点',guardSource],
  pack: ['电池包底部','车头朝右，电池包位于两根车轴之间。中部线槽与两侧的底部护层在模型中分开建模。','中部护板位置',guardSource],
  pair: ['前电驱高压双线','两根粗橙线沿电池包纵向并行，向画面右侧延伸至前桥。切回接口近景，可以看到它们接入前逆变器的一端。','前电驱高压线束',feedSource],
  compressor: ['空调压缩机支路','双线旁边还有一条更细的橙色电缆。它通往空调压缩机，与前电驱供电线束共用中部护板下的空间。','压缩机线束',manual+'GUID-2D23967E-9781-48FF-933D-EFD092B3E1EE.html']
};
const driveViews = {
  ports:{label:'前逆变器',alt:'橙色高压线束、前逆变器低压插头和进液管',points:[
    ['traction',44,44],['logic',88,16],['coolant',11,13],['oil',15,79]]},
  covered:{label:'底部视角 · 车头向右',alt:'电池包下方，黑色中部护板盖住线束',points:[
    ['guard',28,30],['bolts',73,70],['pack',61,16]]},
  under:{label:'底部视角 · 车头向右',alt:'中部护板移至下方，露出高压线束和压缩机电缆',points:[
    ['guard',32,79],['bolts',70,79],['traction',32,26],['compressor',62,26]]}
};
let currentView, selectedRoute, railRequest;
let driveTargets = [];
let railIndex = 0;
function chooseRoute(key) {
  selectedRoute=key;
  for(const item of driveTargets){
    const active = item.key===key;
    item.pin.setAttribute('aria-pressed',active);
    item.row.setAttribute('aria-pressed',active);
    item.row.querySelector('em').hidden=!active;
    item.row.querySelector('.plus').textContent=active?'−':'＋';
    item.group.classList.toggle('active', active);
    if(active) {
      select('#driveRef').textContent='Tesla · '+item.info[2]+' ↗';
      select('#driveRef').href=item.info[3];
    }
  }
}
function plotDrive(anchors) {
  for(const {key,group,line,dot,hit,row} of driveTargets){
    const point=anchors[key];
    group.hidden=row.disabled=!point;
    if(!point) continue;
    const [x,y]=point;
    line.setAttribute('x2',x*16);
    line.setAttribute('y2',y*9);
    dot.setAttribute('cx',x*16);
    dot.setAttribute('cy',y*9);
    hit.style.left=x+'%';
    hit.style.top=y+'%';
  }
  if(!anchors[selectedRoute])chooseRoute('guard');
}
function placeRoutes(view) {
  drivePins.replaceChildren();
  driveParts.replaceChildren();
  driveTargets=driveViews[view].points.map(([key,x,y],i)=>{
    const info=refData[key==='traction'&&view==='under'?'pair':key];
    const group=document.createElement('div');
    group.className='driveCallout';
    group.dataset.key=key;
    group.innerHTML='<svg viewBox="0 0 1600 900" aria-hidden="true"><line x1="'+x*16+'" y1="'+y*9+'"></line><circle r="8"/></svg>'+
      '<button class="targetPoint" tabindex="-1" aria-label="查看'+info[0]+'"></button>'+
      '<button class="routePin" aria-label="'+info[0]+'" aria-controls="route'+i+'" style="left:'+x+'%;top:'+y+'%">'+(i+1)+'</button>';
    drivePins.append(group);
    const pin=group.querySelector('.routePin');
    const hit=group.querySelector('.targetPoint');
    const row=document.createElement('button');
    row.id='route'+i;
    row.className='part';
    row.innerHTML='<span class="number">'+pad(i+1)+'</span><span><strong>'+info[0]+'</strong><em>'+info[1]+'</em></span><span class="plus" aria-hidden="true"></span>';
    row.onclick=pin.onclick=hit.onclick=()=>{railClip.pause();chooseRoute(key);};
    driveParts.append(row);
    return {key,group,pin,hit,row,line:group.querySelector('line'),dot:group.querySelector('circle'),info};
  });
}
function railButton() {
  railPlay.querySelector('path').setAttribute('d',railClip.paused?'M2 1 15 8 2 15Z':'M3 2h3v12H3ZM10 2h3v12h-3Z');
  railPlay.querySelector('span').textContent=railClip.paused?
    (currentView==='motion'&&railIndex<119?'继续播放':'播放拆合'):'暂停';
}
function setDrive(view) {
  railClip.pause();
  currentView=view;
  const motion=view==='motion';
  const pose=motion?'covered':view;
  const data=driveViews[pose];
  select('.railControls').hidden=!motion;
  railClip.hidden=true;
  driveShot.hidden=false;
  driveShot.src=pics[pose];
  driveShot.alt=data.alt;
  select('#driveCamera').textContent=data.label;
  select('#driveOriginal').href='media/'+pose+'.webp';
  select('#driveOriginal').hidden=motion;
  for(const tab of all('[data-view]')) tab.setAttribute('aria-pressed',view===tab.dataset.view);
  placeRoutes(motion?'under':view);
  chooseRoute(view==='ports'||view==='under'?'traction':'guard');
  if(motion)showRailFrame(0);
  else plotDrive(driveTracking.views[view]);
  railButton();
}
function showRailFrame(index){
  if(currentView!=='motion')return;
  railIndex=Math.max(0,Math.min(119,index));
  const pose=Math.max(0,Math.min(48,Math.min(railIndex,119-railIndex)-5));
  plotDrive(driveTracking.motion[pose]);
  railProgress.value=railIndex;
  const seconds=(railIndex/24).toFixed(1);
  select('#railTime').textContent=seconds+' / 5 s';
  railProgress.setAttribute('aria-valuetext',seconds+' 秒');
  if(railClip.readyState>=2){
    railClip.hidden=false;
    driveShot.hidden=true;
  }
}
function railSync(_,info){
  if(currentView!=='motion'||railClip.paused)return;
  if(!railClip.seeking)showRailFrame(Math.floor(info.mediaTime*24+.001));
  railRequest=railClip.requestVideoFrameCallback(railSync);
}
railClip.onplay=()=>{
  railButton();
  if(railClip.requestVideoFrameCallback)railRequest=railClip.requestVideoFrameCallback(railSync);
};
railClip.onpause=()=>{
  if(railRequest!==undefined)railClip.cancelVideoFrameCallback(railRequest);
  railButton();
};
railClip.onended=()=>{if(currentView==='motion')setDrive('covered');};
railClip.onseeked=()=>showRailFrame(Math.floor(railClip.currentTime*24+.001));
if(!railClip.requestVideoFrameCallback)railClip.ontimeupdate=railClip.onseeked;
railClip.onerror=()=>{
  setDrive('under');
  railPlay.hidden=true;

  select('#driveCamera').textContent='动画未加载 · 底部视角';
};
railPlay.onclick=()=>{
  if(!railClip.paused){railClip.pause();return;}
  video.pause();
  macro.pause();
  if(currentView!=='motion'||railIndex===119){
    setDrive('motion');
    railClip.currentTime=0;
  }
  railClip.play().catch(railButton);
};
railProgress.oninput=()=>{
  railClip.pause();
  const frame=Number(railProgress.value);
  railClip.currentTime=(frame+.1)/24;
  showRailFrame(frame);
  railButton();
};
railClip.onclick=()=>railPlay.click();
switchPins.onclick=()=>{
  drivePins.hidden=!drivePins.hidden;
  switchPins.setAttribute('aria-pressed',!drivePins.hidden);
  switchPins.textContent=drivePins.hidden?'显示标注':'隐藏标注';
};
for(const tab of all('[data-view]'))tab.onclick=()=>setDrive(tab.dataset.view);
setDrive('ports');

const tracking = chipPoints;
const macro = select('#macro');
const poster = select('#still');
const macroPlay = select('#microPlay');
const progress = select('#microProgress');
let currentFrame = 144;
let frameRequest;
let showingStill = true;
let failed = false;

function highlight(index) {
  all('.chip-pin').forEach((pin, i) => pin.setAttribute('aria-pressed', i === index));
  all('.layer-line').forEach((line, i) => line.classList.toggle('active', i === index));
  all('#parts .part').forEach((row, i) => {
    row.setAttribute('aria-pressed', i === index);
    row.querySelector('em').hidden = i !== index;
    row.querySelector('.plus').textContent = i === index ? '−' : '＋';
  });
}
function inspect(index) {
  macro.pause();
  if (currentFrame < 92 || currentFrame > 197) showExpanded();
  highlight(index);
}

const marks = layers.map(([name, detail], index) => {
  const pin = document.createElement('button');
  pin.className = 'chip-pin';
  pin.textContent = index + 1;
  pin.setAttribute('aria-label', name);
  pin.setAttribute('aria-controls', 'layer' + index);
  pin.onclick = () => inspect(index);
  const line = document.createElement('span');
  line.className = index % 2 ? 'layer-line right' : 'layer-line';
  const face = document.createElement('button');
  face.className = 'surface';
  face.tabIndex = -1;
  face.setAttribute('aria-label', '查看' + name);
  face.onclick = pin.onclick;
  select('.focusBoard').append(face, line, pin);
  const row = document.createElement('button');
  row.className = 'part';
  row.id = 'layer' + index;
  row.innerHTML = '<span class="number">' + pad(index + 1) + '</span><span><strong>' + name + '</strong><em>' + detail + '</em></span><span class="plus" aria-hidden="true"></span>';
  row.onclick = pin.onclick;
  select('#parts').append(row);
  return {pin, line, face};
});

// Bounds are projected from Blender's evaluated camera and meshes at each native frame.
function showPose(frame) {
  currentFrame = Math.min(288, Math.max(1, frame));
  progress.value = currentFrame;
  const seconds = ((currentFrame - 1) / 24).toFixed(1);
  select('#microTime').textContent = seconds + ' / 12 s';
  select('#pose').textContent = currentFrame < 92 ? '封装分离' : currentFrame <= 197 ? '分层视图' : '封装复位';
  progress.setAttribute('aria-valuetext', seconds + ' 秒，第 ' + currentFrame + ' 帧');
  marks.forEach(({pin, line, face}, i) => {
    const separated = currentFrame >= 92 && currentFrame <= 197;
    pin.hidden = line.hidden = face.hidden = !separated;
    if (!separated) return;
    const [x0, y0, x1, y1] = tracking[currentFrame - 1][i];
    const anchorX = x0 + (x1-x0) * (i % 2 ? .82 : .16);
    const anchorY = y0 + (y1-y0) * (i === 3 ? .72 : .54);
    const labelX = i % 2 ? 87 : 13;
    pin.style.left = labelX + '%';
    pin.style.top = anchorY + '%';
    line.style.setProperty('--anchor-y', anchorY + '%');
    line.style.setProperty('--start', Math.min(labelX, anchorX) + '%');
    line.style.setProperty('--distance', Math.abs(labelX-anchorX) + '%');
    const top = i === 3 ? Math.max(y0, tracking[currentFrame-1][2][3]) : y0;
    face.style.left = x0 + '%';
    face.style.top = top + '%';
    face.style.width = x1-x0 + '%';
    face.style.height = Math.max(.5, y1-top) + '%';
  });
  if (!macro.paused) {
    const phase = Math.min(currentFrame, 289-currentFrame);
    highlight(phase < 61 ? 0 : phase < 80 ? 1 : phase < 105 ? 2 : 3);
  }
}

function playState() {
  const paused = macro.paused;
  macroPlay.querySelector('path').setAttribute('d', paused ? 'M2 1 15 8 2 15Z' : 'M3 2h3v12H3ZM10 2h3v12h-3Z');
  macroPlay.querySelector('span').textContent = paused
    ? (showingStill || macro.ended ? '播放拆合' : '继续播放') : '暂停';
}

function showExpanded() {
  macro.pause();
  showingStill = true;
  macro.hidden = true;
  poster.hidden = false;
  showPose(144);
  playState();
}

function syncVideo(seconds) {
  if (showingStill || macro.seeking) return;
  macro.hidden = false;
  poster.hidden = true;
  showPose(Math.floor(seconds * 24 + .001) + 1);
}

function nextFrame(_, info) {
  if (macro.paused || showingStill) return;
  syncVideo(info.mediaTime);
  frameRequest = macro.requestVideoFrameCallback(nextFrame);
}
macro.onplay = () => {
  playState();
  if (macro.requestVideoFrameCallback) frameRequest = macro.requestVideoFrameCallback(nextFrame);
};
macro.onpause = () => {
  if (frameRequest !== undefined) macro.cancelVideoFrameCallback(frameRequest);
  playState();
};
macro.onseeked = () => syncVideo(macro.currentTime);
macro.onended = () => {
  syncVideo(12);
  playState();
};
if (!macro.requestVideoFrameCallback) macro.ontimeupdate = () => syncVideo(macro.currentTime);
macro.onerror = () => {
  failed = true;
  showExpanded();
  select('.microControls').hidden = true;

  select('#pose').textContent = '封装分层图';
};
macroPlay.onclick = () => {
  if (!macro.paused) {
    macro.pause();
    return;
  }
  video.pause();
  railClip.pause();
  if (showingStill || currentFrame === 288) macro.currentTime = 0;
  showingStill = false;
  macro.play().catch(() => { if (!failed && macro.paused) playState(); });
};
macro.onclick = () => macroPlay.click();
select('#microOpen').onclick = showExpanded;
progress.oninput = () => {
  macro.pause();
  showingStill = false;
  const frame = Number(progress.value);
  if (macro.readyState === 0) macro.preload = 'auto';
  macro.currentTime = (frame - 1 + .1) / 24;
  showPose(frame);
  playState();
};
showPose(144);
highlight(0);
const boardPoints=boardPointsData;
const pairBox=select('.twins');
const pairCopy={
  twin:['两块板共用一个机箱','左侧的 APE 板负责驾驶辅助计算，右侧的 MCU 板负责信息娱乐。中间是冷板，装配后两块板的器件面朝内。'],
  sink:['中间的冷板','两颗智驾处理器和一颗座舱处理器通过导热界面与冷板接触。这里展示热量传到冷板的路径，省略板内冷却液流道。'],
  ape:['APE 驾驶辅助计算板','两个大封装是智驾处理器 A 和 B。编号 1–4 标出四颗 UFS 存储器。点 A 查看顶盖下的裸片，以及封装基板与计算板之间的焊球。'],
  socB:['处理器 B','它位于原厂板照的右侧。对照左侧处理器 A，可以看到两组相似的处理器、存储和供电布局。A、B 是教学编号。'],
  ice:['MCU 信息娱乐板','这里的 MCU 指媒体控制单元。右上方的 ICE 处理器承担信息娱乐计算，它下方的 eMMC 保存需要断电保留的数据。'],
  cpu:['ICE 信息娱乐处理器','座舱处理器位于大面积金属顶盖下方。切回智驾板，可以对照两类计算任务使用的硬件。'],
  flash:['eMMC 嵌入式闪存','位于 ICE 处理器下方，用于持久存储。智驾板上使用的是 UFS，位置和封装也不同。']
};
let cardView='twin';
function pairText(k){
  const [title,copy]=pairCopy[k]||['UFS 存储器 '+k.slice(-2).toUpperCase(),'这是一处非易失性存储器。两颗智驾处理器附近各有两处 UFS，点选其他编号可以比较位置。'];
  select('#pairInfo h3').textContent=title;
  select('#pairInfo p').textContent=copy;
  all('.boardhot').forEach(el=>el.setAttribute('aria-pressed',el.dataset.spot===k));
}
function visitChip(){
  railClip.pause();video.pause();showExpanded();highlight(0);
  select('#backBoard').hidden=false;
  select('#chip-detail').scrollIntoView();
}
select('#inspectA').onclick=visitChip;
select('#backBoard').onclick=()=>{macro.pause();select('#computer').scrollIntoView()};
function setCard(k){
  cardView=k;
  all('.boardbar [data-card]').forEach(button=>button.setAttribute('aria-pressed',button.dataset.card===k));
  all('.boardhot').forEach(el=>el.remove());
  select('#pairShot').src=pics[k];
  select('#pairLegend').textContent={twin:'器件面 · 双板对照',ape:'驾驶辅助计算板 · APE',ice:'信息娱乐板 · MCU'}[k];
  select('#pairModel').href='./?node='+({twin:'computer&shot=twin',ape:'apboard&assembled=1',ice:'mcu&assembled=1'})[k];
  select('#pairShot').alt=pairCopy[k][0];
  select('#pairOriginal').href='media/'+k+'.webp';
  const spots=k==='twin'?[['ape','01','查看智驾板',24,40],['sink','02','查看冷板',50,48],['ice','03','查看座舱板',76,62]]:
    k==='ape'?[['socA','A','拆解处理器 A'],['socB','B','查看处理器 B'],...['a1','a2','b1','b2'].map((id,i)=>['ape-ufs-'+id,String(i+1),'查看 UFS '+id.toUpperCase()])]:
    [['ice','ICE','查看 ICE 处理器'],['ice-emmc','eMMC','查看 eMMC 闪存']];
  for(let [key,label,title,x,y] of spots){
    if(x==null){
      const [layer,[,u,v]]=boardPoints[key];
      x=50+(layer==='ape'?1:-1)*100*u/411;
      y=50-100*v/(411*9/16);
    }
    const btn=document.createElement('button');
    btn.className='boardhot';btn.textContent=label;btn.setAttribute('aria-label',title);
    btn.dataset.spot=k==='ice'?(key==='ice'?'cpu':'flash'):key;
    btn.style.setProperty('--x',x+'%');btn.style.setProperty('--y',y+'%');
    btn.onclick=()=>{if(k==='twin'&&key!=='sink')setCard(key);else if(key==='socA')visitChip();else pairText(btn.dataset.spot)};
    pairBox.append(btn);
  }
  pairText(k);
}
all('.boardbar [data-card]').forEach(button=>button.onclick=()=>setCard(button.dataset.card));
setCard('twin');

document.addEventListener('visibilitychange',()=>{if(document.hidden){video.pause();macro.pause();railClip.pause()}});
