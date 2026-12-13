// Only the common document and fingerprinted runtime assets in this project's
// scope are eligible. Other GitHub Pages routes, manuals and media requests
// (including video ranges) retain the browser's normal caching semantics.
const root=new URL(self.registration.scope);
const prefix='highland-model:'+root.pathname;
const shell=prefix+'shell-'+"f96ae159e98d";
const assets=prefix+'assets';
const canonical=new URL('./',root).href;
const files=new Set(["./assets/studio/display0.webp?v=0ef7843b2382","./assets/studio/display1.webp?v=93cdea446375","./media/hero.webp?v=95aa93e4a8a2","./media/hero-sm.webp?v=b3894269e8b1","./media/portrait.webp?v=1807282461ab","./media/domain-ap.webp?v=dd4c2e4e35af","./media/domain-ch.webp?v=a1e9de4d3e5f","./media/domain-hv.webp?v=faf9d486f576","./media/domain-body.webp?v=a16552d32e41","./media/domain-cab.webp?v=b70ff546b7ad","./assets/studio/computer.glb.gzbin?v=6ec6158d53a1","./assets/studio/pcb.glb.gzbin?v=bea314f47316","./assets/studio/compute-board.glb.gzbin?v=dd2fa4480888","./assets/studio/package-a.glb.gzbin?v=d24dfdc24fff","./assets/studio/package-b.glb.gzbin?v=34e8ea517c13","./assets/studio/coach.glb.gzbin?v=6b36e5f076e4","./assets/studio/equipment.glb.gzbin?v=3ee383d1f65d","./assets/studio/battery.glb.gzbin?v=3947164457f2","./assets/studio/front.glb.gzbin?v=3f3d5eedcd1a","./assets/studio/rear.glb.gzbin?v=d2b908a3755f","./assets/studio/harness.glb.gzbin?v=85edb5f18810","./assets/studio/thermal.glb.gzbin?v=ce79964afeb4","./assets/studio/rims.glb.gzbin?v=f0fa8c0b40ec","./assets/studio/running.glb.gzbin?v=a2ba390c0136","./assets/studio/chassis.glb.gzbin?v=455dcea5b01a","./assets/studio/media-board.glb.gzbin?v=b54b0a401e15","./assets/start-v2/road.gzbin?v=504afa1b12e2","./assets/start-v2/systems.gzbin?v=0b39482e1b40","./assets/start-v2/circuits.gzbin?v=3389cc71f5c2","./assets/quick/brakes.gzbin?v=2bb000c900cb","./assets/quick/front-steer.gzbin?v=8ea3ed85c4f4","./assets/quick/brake-control.gzbin?v=c94f6e480928","./assets/quick/cell-case.gzbin?v=85c7c3701c57","./assets/quick/rear-inverter.gzbin?v=0a1e6a46e407","./assets/quick/supply.gzbin?v=4a7453111b93","./assets/quick/coolant.gzbin?v=e0f106ff4ed0","./assets/quick/camera-port.gzbin?v=9dfc54ce70f4","./assets/start-v2/catalogue.gzbin?v=b076d2c5272d","./vehicle-v2.min.js?v=a321e4e75de3"].map(path=>new URL(path,root).href));

self.addEventListener('install',event=>{
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const names=await caches.keys();
    await Promise.all(names.filter(k=>k.startsWith(prefix+'shell-')&&k!==shell).map(k=>caches.delete(k)));
    const cache=await caches.open(assets);
    const keys=await cache.keys();
    await Promise.all(keys.filter(r=>!files.has(r.url)).map(r=>cache.delete(r)));
    await self.clients.claim();
  })());
});
const isIndex=url=>url.origin===root.origin&&(url.pathname===root.pathname||url.pathname===root.pathname+'index.html');

async function rememberPage(url){
  const cache=await caches.open(shell);
  if(await cache.match(canonical))return;
  // Reuse the original navigation's HTTP cache entry without a new download.
  const response=await fetch(url,{cache:'only-if-cached',mode:'same-origin',credentials:'same-origin'});
  if(response.ok&&response.type==='basic'&&response.headers.get('content-type')?.includes('text/html')){
    const text=await response.clone().text();
    if(text.includes('data-release="'+"f96ae159e98d"+'"'))await cache.put(canonical,response);
  }
}
self.addEventListener('message',event=>{
  if(!event.source?.url)return;
  const url=new URL(event.source.url);
  if(!isIndex(url)||url.searchParams.has('qa'))return;
  url.hash='';
  if(event.data==='prime')event.waitUntil(rememberPage(url.href).catch(()=>{}));
  if(Array.isArray(event.data))event.waitUntil((async()=>{
    const cache=await caches.open(assets);
    for(const path of event.data){
      if(!files.has(path)||await cache.match(path))continue;
      // Only promote entries already held in the HTTP cache. Never initiate
      // a network request for a pack a visitor hasn't chosen to view.
      const r=await fetch(path,{mode:'same-origin',cache:'only-if-cached'}).catch(()=>null);
      if(r?.status===200&&r.type==='basic')await cache.put(path,r);
    }
  })().catch(()=>{}));
});

self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||req.headers.has('range')||['reload','no-store'].includes(req.cache))return;
  const url=new URL(req.url);
  if(req.mode==='navigate'&&isIndex(url)&&!url.searchParams.has('qa')&&!url.searchParams.has('build')){
    event.respondWith(caches.open(shell).then(c=>c.match(canonical)).catch(()=>null).then(r=>r||fetch(req)));
    return;
  }
  if(!files.has(req.url))return;
  const result=(async()=>{
    const cache=await caches.open(assets).catch(()=>null);
    const hit=await cache?.match(req).catch(()=>null);
    if(hit)return {response:hit};
    const response=await fetch(req);
    // Clone before handing the stream to the browser, which locks its body.
    if(cache&&response.status===200&&response.type==='basic')return {response,copy:response.clone(),cache};
    return {response};
  })();
  event.waitUntil(result.then(({cache,copy})=>copy&&cache.put(req,copy)).catch(()=>{}));
  event.respondWith(result.then(({response})=>response));
});
