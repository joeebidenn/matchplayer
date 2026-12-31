'use strict';
importScripts('./js/version.js');
const CACHE='matchplayer-'+APP_VERSION;
const ASSETS=['./index.html','./settings.html','./css/theme.css?v=1.0.0','./css/settings.css?v=1.0.0','./js/preferences.js?v=1.0.0','./js/i18n.js?v=1.0.0','./js/settings-bridge.js?v=1.0.0','./js/settings-page.js?v=1.0.0','./i18n/es.js?v=1.0.0','./i18n/en.js?v=1.0.0','./css/app.css?v=1.0.0','./js/version.js?v=1.0.0','./js/ab-loop.js?v=1.0.0','./js/config.js?v=1.0.0','./js/viewers.js?v=1.0.0','./js/pan-zoom.js?v=1.0.0','./js/drawing.js?v=1.0.0','./js/media-box.js?v=1.0.0','./js/media-column.js?v=1.0.0','./js/layout.js?v=1.0.0','./js/app.js?v=1.0.0','./manifest.webmanifest?v=1.0.0','./icons/icon-192.png','./icons/icon-512.png','./icons/matchplayer-icon-transparent.svg','./icons/matchplayer-icon.svg'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS.map(url=>new Request(new URL(url,self.registration.scope),{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>(k.startsWith('mediabox-')||k.startsWith('matchplayer-'))&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||new URL(req.url).origin!==self.location.origin)return;
  if(req.mode==='navigate'){
    event.respondWith(fetch(req).catch(async()=>{const cached=await caches.match(req,{ignoreSearch:true});if(cached)return cached;const url=new URL(req.url);return url.pathname.endsWith('/settings.html')?caches.match('./settings.html'):caches.match('./index.html');}));
    return;
  }
  if(!ASSETS.some(a=>new URL(a,self.registration.scope).href===req.url))return;
  event.respondWith(caches.match(req).then(response=>response||fetch(req)));
});
