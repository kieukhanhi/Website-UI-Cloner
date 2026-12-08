import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright';
import AdmZip from 'adm-zip';
import {createServer} from '../src/server.js';

test('full pipeline: discover, capture, clone, preview, compare, pack, extract and run', {timeout:180000},async t=>{
 const workspace=await mkdtemp(path.join(os.tmpdir(),'pipeline-'));let postCount=0;
 const fixture=http.createServer((req,res)=>{
  if(req.method==='POST'){postCount++;res.end('no');return;}
  if(req.url==='/style.css'){res.setHeader('Content-Type','text/css');res.end('html,body{margin:0;color:#123456;background:white}h1{font-size:32px}@media(max-width:500px){h1{font-size:22px}}');return;}
  if(req.url!=='/'&&req.url!=='/about'){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type','text/html');
  res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fixture</title><link rel="stylesheet" href="/style.css"></head><body><h1>'+ (req.url==='/'?'Home':'About')+'</h1><a id="nav" href="'+(req.url==='/'?'/about':'/')+'">Next</a></body></html>');
 });
 const server=createServer({workspace});
 await Promise.all([new Promise(r=>fixture.listen(0,'127.0.0.1',r)),new Promise(r=>server.listen(0,'127.0.0.1',r))]);
 t.after(async()=>{await Promise.all([new Promise(r=>fixture.close(r)),new Promise(r=>server.close(r))]);await rm(workspace,{recursive:true,force:true});});
 const base='http://127.0.0.1:'+server.address().port,url='http://127.0.0.1:'+fixture.address().port+'/';
 const api=async(route,body)=>{
  const res=await fetch(base+route,{method:body===undefined?'GET':'POST',headers:{'X-Cloner-Local':'1','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});assert.ok(res.ok,await res.clone().text());return res.json();
 };
 const wait=async(j,prefix)=>{
  for(let i=0;i<450&&j.status==='running';i++){await new Promise(r=>setTimeout(r,250));j=await api(prefix+j.id);}
  assert.equal(j.status,'completed',j.error||j.message);return j;
 };
 const project={id:'550e8400-e29b-41d4-a716-446655440000',name:'Fixture pipeline',url,scope:'all',mode:'auto',limit:4,depth:1,viewport:['1440','390'],capture:['dom','assets','interactions','screenshots']};
 const scan=await wait(await api('/api/scan',{project}),'/api/jobs/');
 assert.deepEqual(scan.pages.map(p=>p.url).sort(),[url,url+'about'].sort());
 const capture=await wait(await api('/api/capture',{project,targets:scan.pages.map(p=>p.url)}),'/api/jobs/');
 assert.equal(capture.captures.length,4);assert.ok(capture.captures.every(c=>c.status==='ok'),JSON.stringify(capture.captures));
 for(let i=0;i<30;i++){if((await api('/api/captures')).some(c=>c.id===capture.id))break;await new Promise(r=>setTimeout(r,100));}
 const clone=(await wait(await api('/api/clone',{captureId:capture.id}),'/api/clone/')).report;
 assert.equal(clone.pages.length,2);
 const preview=await api('/api/preview',{cloneId:clone.id});
 assert.equal((await fetch(preview.url)).status,200);await api('/api/preview/stop',{});
 const compare=(await wait(await api('/api/compare',{cloneId:clone.id}),'/api/compare/')).report;
 assert.equal(compare.summary.mainCompared,4,JSON.stringify(compare.results));assert.equal(compare.summary.errors,0);
 assert.ok(compare.summary.mainSimilarity>=98,JSON.stringify(compare.summary));
 const originalFolder=clone.folder;await writeFile(path.join(originalFolder,'.env'),'PRIVATE_SECRET');await mkdir(path.join(originalFolder,'raw'),{recursive:true});await writeFile(path.join(originalFolder,'raw','session.json'),'SECRET');
 const rejected=await fetch(base+'/api/pack',{method:'POST',headers:{'X-Cloner-Local':'1','Content-Type':'application/json'},body:JSON.stringify({cloneId:clone.id})});assert.equal(rejected.status,400);
 const simple=(await wait(await api('/api/pack',{cloneId:clone.id,confirmed:true}),'/api/pack/')).report;
 const download=await fetch(base+'/package/'+simple.id+'/website.zip');assert.equal(download.status,200);assert.equal(download.headers.get('content-type'),'application/zip');
 const zip=new AdmZip(Buffer.from(await download.arrayBuffer())),names=zip.getEntries().map(e=>e.entryName);
 assert.ok(names.includes('website/index.html'));assert.ok(names.includes('serve.mjs'));assert.ok(names.includes('reports/pack.html'));
 assert.ok(!names.some(n=>/\.env|session\.json|capture|comparison\/|\.png$/.test(n)));
 const full=(await wait(await api('/api/pack',{cloneId:clone.id,confirmed:true,includeReport:true,compareId:compare.id}),'/api/pack/')).report;
 const detailed=new AdmZip(await readFile(path.join(workspace,full.id,'website.zip')));
 assert.ok(detailed.getEntry('reports/comparison/report.html'));assert.ok(detailed.getEntry('reports/comparison/images/0001-diff.png'));
 assert.equal((await api('/api/packages/'+clone.id)).length,2);
 const catalog=await api('/api/workspace'),group=catalog.find(g=>g.projectId===project.id);
 assert.equal(group.scans.length,1);assert.equal(group.captures.length,1);assert.equal(group.clones[0].packages.length,2);assert.equal(group.clones[0].comparisons.length,1);
 const extracted=path.join(workspace,'extracted');zip.extractAllTo(extracted,true);
 const probe=http.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
 const proc=spawn(process.execPath,['serve.mjs'],{cwd:extracted,env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','pipe']});
 let browser;
 try{
  await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Standalone start timeout')),10000);proc.stdout.once('data',()=>{clearTimeout(timeout);resolve();});proc.once('error',e=>{clearTimeout(timeout);reject(e);});proc.once('exit',code=>{clearTimeout(timeout);reject(Error('Standalone exited '+code));});});
  browser=await chromium.launch();const page=await browser.newPage({viewport:{width:390,height:844}}),outside=[];
  page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:'+port+'/'))outside.push(r.url());});
  await page.goto('http://127.0.0.1:'+port+'/');assert.equal(await page.locator('h1').textContent(),'Home');assert.equal(await page.locator('h1').evaluate(e=>getComputedStyle(e).fontSize),'22px');
  await page.locator('#nav').click();assert.equal(await page.locator('h1').textContent(),'About');assert.deepEqual(outside,[]);assert.equal(postCount,0);
 }finally{if(browser)await browser.close();if(proc.exitCode===null&&proc.signalCode===null){const exited=once(proc,'exit');proc.kill();await exited;}}
});
