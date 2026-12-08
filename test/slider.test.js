import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createServer} from '../src/server.js';

test('capture hidden carousel images and replay local navigation, fade, autoplay and breakpoints', {timeout:120000},async t=>{
 const workspace=await mkdtemp(path.join(os.tmpdir(),'slider-test-'));
 const imageHits=new Set();
 const fixture=http.createServer((req,res)=>{
  if(/^\/[a-z]+\.svg$/.test(req.url)){
   imageHits.add(req.url);res.setHeader('Content-Type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="'+(req.url==='/second.svg'?'red':req.url==='/third.svg'?'blue':'green')+'"/></svg>');return;
  }
  if(req.url!=='/'){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type','text/html');
  res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}.carousel,.swiper{width:100%;position:relative}.carousel-item{display:none}.carousel-item.active{display:block}.carousel img{width:100%;height:80px;object-fit:cover}.swiper-wrapper{display:flex}.swiper-slide{flex:0 0 100%;height:80px}.swiper-slide img{width:100%;height:80px}.swiper{overflow:hidden}</style></head><body>'+
  '<div id="hero" class="carousel carousel-fade" data-bs-interval="500"><div class="carousel-inner"><div class="carousel-item active"><img src="/first.svg"></div><div class="carousel-item"><img src="/first.svg" data-src="/second.svg"></div><div class="carousel-item"><img data-lazy="/third.svg"></div></div><button data-bs-slide="prev">Previous</button><button data-bs-slide="next">Next</button><button data-bs-slide-to="0">1</button><button data-bs-slide-to="1">2</button><button data-bs-slide-to="2">3</button></div>'+
  '<div id="cards" class="swiper" data-swiper=\'{"slidesPerView":1,"breakpoints":{"768":{"slidesPerView":2}},"autoplay":false,"loop":false}\'><div class="swiper-wrapper"><div class="swiper-slide swiper-slide-active">A</div><div class="swiper-slide">B</div><div class="swiper-slide">C</div></div><button class="swiper-button-prev">Prev</button><button class="swiper-button-next">Next</button></div>'+
  '<div id="flex" class="flexslider" data-flexslider=\'{"animation":"fade","slideshow":false}\'><ul class="slides"><li class="flex-active-slide">One</li><li>Two</li></ul><a href="#" class="flex-prev">Prev</a><a href="#" class="flex-next">Next</a></div><button data-bs-target="#hero" data-bs-slide="next" id="external-next">External next</button>'+
  '<div id="auto" class="carousel carousel-fade" data-bs-ride="carousel" data-bs-interval="350"><div class="carousel-inner"><div class="carousel-item active">One</div><div class="carousel-item">Two</div></div></div></body></html>');
 });
 const server=createServer({workspace});await Promise.all([new Promise(r=>fixture.listen(0,'127.0.0.1',r)),new Promise(r=>server.listen(0,'127.0.0.1',r))]);
 t.after(async()=>{await Promise.all([new Promise(r=>fixture.close(r)),new Promise(r=>server.close(r))]);await rm(workspace,{recursive:true,force:true});});
 const url='http://127.0.0.1:'+fixture.address().port+'/',base='http://127.0.0.1:'+server.address().port;
 const api=async(route,body)=>{const res=await fetch(base+route,{method:body===undefined?'GET':'POST',headers:{'X-Cloner-Local':'1','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});assert.ok(res.ok,await res.clone().text());return res.json();};
 const wait=async(j,prefix)=>{for(let i=0;i<240&&j.status==='running';i++){await new Promise(r=>setTimeout(r,250));j=await api(prefix+j.id);}assert.equal(j.status,'completed',j.error||j.message);return j;};
 const project={name:'Slider fixture',url,scope:'single',mode:'auto',limit:1,depth:0,viewport:['390'],capture:['dom','assets','interactions','screenshots']};
 const cap=await wait(await api('/api/capture',{project,targets:[url]}),'/api/jobs/');
 assert.equal(cap.captures[0].status,'ok',JSON.stringify(cap.captures));
 const dir=path.join(cap.folder,cap.captures[0].path);
 const info=JSON.parse(await readFile(path.join(dir,'sliders.json'),'utf8'));
 assert.equal(info.sliders.length,4);assert.equal(info.sliders[0].kind,'swiper');
 assert.ok(imageHits.has('/second.svg'));assert.ok(imageHits.has('/third.svg'));
 const resources=JSON.parse(await readFile(path.join(dir,'assets.json'),'utf8'));
 for(const img of ['second.svg','third.svg'])assert.ok(resources.some(r=>r.url.endsWith('/'+img)&&r.status==='ok'),img);
 for(let i=0;i<30;i++){if((await api('/api/captures')).some(c=>c.id===cap.id))break;await new Promise(r=>setTimeout(r,100));}
 const clone=(await wait(await api('/api/clone',{captureId:cap.id}),'/api/clone/')).report;
 assert.equal(clone.pages[0].sliders,4);
 const preview=await api('/api/preview',{cloneId:clone.id}),browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),outside=[],errors=[];
  page.on('request',r=>{if(!r.url().startsWith(preview.url))outside.push(r.url());});page.on('pageerror',e=>errors.push(e.message));
  await page.goto(preview.url);
  const hero=page.locator('#hero');assert.equal(await hero.getAttribute('data-clone-slider-index'),'0');
  await hero.locator('[data-bs-slide=next]').click();assert.equal(await hero.getAttribute('data-clone-slider-index'),'1');
  const img=hero.locator('.carousel-item').nth(1).locator('img');
  await img.evaluate(el=>el.decode());assert.equal(await img.evaluate(el=>el.naturalWidth),160);
  assert.notEqual(await img.getAttribute('src'),await hero.locator('img').first().getAttribute('src'));
  await hero.locator('[data-bs-slide-to="2"]').click();assert.equal(await hero.getAttribute('data-clone-slider-index'),'2');
  await hero.locator('[data-bs-slide=next]').click();assert.equal(await hero.getAttribute('data-clone-slider-index'),'0');
  await hero.locator('[data-bs-slide=prev]').click();assert.equal(await hero.getAttribute('data-clone-slider-index'),'2');
  await page.locator('#external-next').click();assert.equal(await hero.getAttribute('data-clone-slider-index'),'0');
  await page.locator('#flex .flex-next').click();assert.equal(await page.locator('#flex').getAttribute('data-clone-slider-index'),'1');
  const cards=page.locator('#cards');await cards.locator('.swiper-button-next').click();assert.equal(await cards.getAttribute('data-clone-slider-index'),'1');
  await page.setViewportSize({width:900,height:844});await page.waitForTimeout(100);
  const width=await cards.locator('.swiper-slide').first().evaluate(el=>el.getBoundingClientRect().width);
  assert.ok(width>=440&&width<=460,String(width));
  assert.equal(await cards.locator('.swiper-button-next').isDisabled(),true);
  const auto=page.locator('#auto'),initial=await auto.getAttribute('data-clone-slider-index');
  await page.waitForFunction(v=>document.getElementById('auto').dataset.cloneSliderIndex!==v,initial,{timeout:2500});
  assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
 }finally{await browser.close();await api('/api/preview/stop',{});}
});
