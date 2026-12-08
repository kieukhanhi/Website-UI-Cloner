import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {createServer} from '../src/server.js';
test('scan and capture authorized local fixture, no POST or logout', {timeout:90000},async t=>{
 let posts=0,logouts=0;
 const fixture=http.createServer((req,res)=>{
   if(req.method==='POST'){posts++;res.end('no');return;}
   if(req.url==='/logout')logouts++;
   if(req.url==='/sitemap.xml'){res.setHeader('Content-Type','text/xml');res.end('<urlset><url><loc>http://127.0.0.1:'+fixture.address().port+'/about</loc></url></urlset>');return;}
   if(req.url==='/style.css'){res.setHeader('Content-Type','text/css');res.end('body{color:rgb(12,34,56)}');return;}
   if(req.url==='/script.js'){res.setHeader('Content-Type','application/javascript');res.end('fetch("/write",{method:"POST"}).catch(()=>{});');return;}
   if(req.url==='/icon.svg'){res.setHeader('Content-Type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20"/></svg>');return;}
   res.setHeader('Content-Type','text/html');
   res.end('<!doctype html><title>Fixture</title><link rel="stylesheet" href="/style.css"><script src="/script.js"></script><h1>Test</h1><a href="/about">About</a><a href="/logout">Logout</a><a href="https://example.com">Outside</a><button>Open</button><img src="/icon.svg">');
 });
 await new Promise(r=>fixture.listen(0,'127.0.0.1',r));
 const workspace=await mkdtemp(path.join(os.tmpdir(),'cloner-'));
 const server=createServer({workspace});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await Promise.all([new Promise(r=>server.close(r)),new Promise(r=>fixture.close(r))]);await rm(workspace,{recursive:true,force:true});});
 const base='http://127.0.0.1:'+server.address().port,url='http://127.0.0.1:'+fixture.address().port+'/';
 const project={name:'Fixture',url,scope:'all',mode:'auto',limit:4,depth:2,viewport:['390'],capture:['dom','assets','interactions','screenshots']};
 const api=async(route,body)=>{const res=await fetch(base+route,{method:body?'POST':'GET',headers:{'X-Cloner-Local':'1','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});assert.ok(res.ok,await res.clone().text());return res.json();};
 const wait=async j=>{for(let i=0;i<160;i++){const x=await api('/api/jobs/'+j.id);if(x.status!=='running'){await new Promise(r=>setTimeout(r,500));return x;}await new Promise(r=>setTimeout(r,300));}throw Error('Job timeout');};
 const scan=await wait(await api('/api/scan',{project}));assert.equal(scan.status,'completed',scan.message);assert.deepEqual(scan.pages.map(p=>p.url).sort(),[url,url+'about'].sort());
 const cap=await wait(await api('/api/capture',{project,targets:[url]}));assert.equal(cap.status,'completed',cap.message);assert.equal(cap.captures[0]?.status,'ok',JSON.stringify(cap.captures));
 const folder=path.join(cap.folder,cap.captures[0].path), names=await readdir(folder);
 for(const n of ['original.html','dom.html','styles.json','interactions.json','screenshot.png','assets.json','meta.json'])assert.ok(names.includes(n),n);
 const assetRows=JSON.parse(await readFile(path.join(folder,'assets.json'),'utf8'));
 assert.ok(assetRows.some(a=>a.mime==='text/css'&&a.status==='ok'));
 assert.ok(assetRows.some(a=>a.mime==='image/svg+xml'&&a.status==='ok'));
 assert.ok(assetRows.some(a=>a.type==='script'&&a.status==='ok'));
 assert.equal(posts,0);assert.equal(logouts,0);
 assert.equal(JSON.parse(await readFile(path.join(cap.folder,'manifest.json'),'utf8')).status,'completed');
});
