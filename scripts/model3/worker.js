// Only the common document and fingerprinted runtime assets in this project's
// scope are eligible. Other GitHub Pages routes, manuals and media requests
// (including video ranges) retain the browser's normal caching semantics.
const root=new URL(self.registration.scope);
const prefix='highland-model:'+root.pathname;
const shell=prefix+'shell-'+__RELEASE__;
const assets=prefix+'assets';
const canonical=new URL('./',root).href;
const files=new Set(__FILES__.map(path=>new URL(path,root).href));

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
    if(text.includes('data-release="'+__RELEASE__+'"'))await cache.put(canonical,response);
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
