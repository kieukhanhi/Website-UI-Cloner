import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {createServer} from '../src/server.js';
test('clone stored captures into isolated multi-page HTML CSS JS', {timeout:60000},async t=>{
 const workspace=await mkdtemp(path.join(os.tmpdir(),'clone-test-')),id=randomUUID(),dir=path.join(workspace,id);
 await mkdir(path.join(dir,'assets'),{recursive:true});
 t.after(()=>rm(workspace,{recursive:true,force:true}));
 const origin='https://fixture.example',url=origin+'/',about=origin+'/about';
 const put=async(name,mime,type,content)=>{
  const h=createHash('sha256').update(content).digest('hex'),file='assets/'+h+'.bin';
  await writeFile(path.join(dir,file),content);return {url:origin+name,mime,type,file,status:'ok'};
 };
 const assets=[
  await put('/style.css','text/css','stylesheet','@import "nested.css";body{color:rgb(12,34,56);background-image:url("/icon.svg")}@media(max-width:500px){h1{font-size:22px}}.modal{display:none}'),
  await put('/nested.css','text/css','stylesheet','h1{font-weight:700}'),
  await put('/icon.svg','image/svg+xml','image','<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20"/></svg>'),
  await put('/evil.js','application/javascript','script','fetch("https://fixture.example/write",{method:"POST"})')
 ];
 const caps=[];
 for(const [i,u,w] of [[1,url,'1440'],[2,url,'390'],[3,about,'1440']]){
  const sub='captures/'+String(i).padStart(4,'0')+'-'+w,folder=path.join(dir,sub);await mkdir(folder,{recursive:true});
  const html='<!doctype html><html><head><title>Fixture</title><link rel="stylesheet" href="/style.css"></head><body><h1>Test</h1><a id="about" href="/about">About</a><a id="outside" href="https://outside.example">Outside</a><img id="icon" src="/icon.svg"><script src="/evil.js"></script><button id="open" data-bs-toggle="modal" data-bs-target="#modal">Open</button><div id="modal" class="modal" hidden><button id="close" data-bs-dismiss="modal">Close</button></div><form action="/write"><input value="secret"><button>Send</button></form></body></html>';
  await writeFile(path.join(folder,'dom.html'),html);
  await writeFile(path.join(folder,'meta.json'),JSON.stringify({url:u,label:'default'}));
  await writeFile(path.join(folder,'assets.json'),JSON.stringify(assets));
  caps.push({url:u,width:w,path:sub,status:'ok'});
 }
 await writeFile(path.join(dir,'manifest.json'),JSON.stringify({id,type:'capture',status:'completed',config:{name:'Fixture',url},captures:caps}));
 const apiServer=createServer({workspace});await new Promise(r=>apiServer.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>apiServer.close(r)));
 const api=async(route,body)=>{const r=await fetch('http://127.0.0.1:'+apiServer.address().port+route,{method:body?'POST':'GET',headers:{'X-Cloner-Local':'1','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});assert.ok(r.ok,await r.clone().text());return r.json();};
 assert.equal((await api('/api/captures'))[0].id,id);
 let job=await api('/api/clone',{captureId:id});
 for(let i=0;i<100&&job.status==='running';i++){await new Promise(r=>setTimeout(r,100));job=await api('/api/clone/'+job.id);}
 assert.equal(job.status,'completed',job.error);const report=job.report;assert.equal(report.pages.length,2);assert.equal(report.states.length,1);assert.equal(report.assets,3);
 const out=report.folder,html=await readFile(path.join(out,'index.html'),'utf8');
 assert.ok(!html.includes('evil.js'));assert.ok(!html.includes('value="secret"'));assert.ok(report.warnings.some(w=>w.type==='unmapped-link'));
 const staticServer=http.createServer(async(req,res)=>{try{const p=path.join(out,new URL(req.url,'http://local').pathname==='/'?'index.html':new URL(req.url,'http://local').pathname.slice(1));const ext=path.extname(p);res.setHeader('Content-Type',({'.html':'text/html','.css':'text/css','.js':'application/javascript','.svg':'image/svg+xml'})[ext]||'application/octet-stream');res.end(await readFile(p));}catch{res.writeHead(404);res.end();}});
 await new Promise(r=>staticServer.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>staticServer.close(r)));
 const browser=await chromium.launch();
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}}),external=[];
 page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:'))external.push(r.url());});
 await page.goto('http://127.0.0.1:'+staticServer.address().port+'/');
 assert.equal(await page.locator('body').evaluate(e=>getComputedStyle(e).color),'rgb(12, 34, 56)');
 assert.equal(await page.locator('h1').evaluate(e=>getComputedStyle(e).fontSize),'22px');
 assert.equal(await page.locator('#icon').evaluate(e=>e.complete&&e.naturalWidth>0),true);
 await page.locator('#open').click();assert.equal(await page.locator('#modal').isVisible(),true);
 await page.locator('#close').click();assert.equal(await page.locator('#modal').isVisible(),false);
 await page.locator('#about').click();assert.match(page.url(),/\/pages\/about-/);
 assert.deepEqual(external,[]);
 }finally{await browser.close();}
});
