// Stretch the observation-to-actuation interval while keeping a single continuous clock.
export const slowStart=1.8,slowEnd=3.35;
const screenTime=t=>Math.min(t,slowStart)/.55+Math.max(0,Math.min(t,slowEnd)-slowStart)/.18+Math.max(0,t-slowEnd)/.55;
const slowIn=screenTime(slowStart),slowOut=screenTime(slowEnd);
const simTime=u=>Math.min(u,slowIn)*.55+Math.max(0,Math.min(u,slowOut)-slowIn)*.18+Math.max(0,u-slowOut)*.55;
export function advanceFilm(key,time,dt){
  return key==='cutin-case'?simTime(screenTime(time)+dt):time+dt*.55;
}
export function cutinCaption(a){
  const {t}=a;
  return t<1.4?'红色本车驶入左弯，橙色邻车位于左前方。':!a.observed?'橙车向右偏移，前视摄像头捕捉到横向运动。':!a.computing?'前视图像沿青色路径进入 HW4 计算板。':!a.requested?'智驾计算板已收到图像，正在评估邻车切入后的间距。':!a.brakeReceived?'HW4 同时请求转向和减速，黄色通往转向器，红色通往制动液压单元。':!a.hydraulic?'转向器收到请求，制动液压单元向左前制动钳传递压力。':a.left>.05?'前轮向左转，制动钳夹紧制动盘，轮速观测反馈给底盘控制器。':'橙车完成切入。本车释放制动，沿弯道跟车，车距逐渐恢复。';
}
