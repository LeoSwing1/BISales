// Network-only: never cache CRM data, sessions, recordings, or recovery pages.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>new Response('<!doctype html><meta name="viewport" content="width=device-width"><title>BI Sales offline</title><h1>BI Sales is offline</h1><p>Reconnect to the internet before entering customer records.</p><a href="/">Retry</a>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})))});
self.addEventListener('push',e=>e.waitUntil(self.registration.showNotification('BI Sales',{body:'You have a new workspace alert. Open BI Sales to review it.',tag:'bi-sales-alert',icon:'/icon-192.png'})));
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});const w=windows.find(c=>new URL(c.url).origin===self.location.origin);if(w){await w.focus();return}await self.clients.openWindow('/')})())});
