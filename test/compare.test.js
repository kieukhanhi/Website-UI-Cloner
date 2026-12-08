import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {createServer} from '../src/server.js';
test('preview isolation, pixel comparison and persistent report', {timeout:90000},async t=>{
 const workspace=await mkdtemp(path.join(os.tmpdir(),'compare-')),captureId=randomUUID(),cloneId=randomUUID();
 const cdir=path.join(workspace,captureId),kdir=path.join(workspace,cloneId),website=path.join(kdir,'website');
 const rel='captures/0001-390',source='https://example.test/';
 await mkdir(path.join(cdir,rel),{recursive:true});await mkdir(website,{recursive:true});
 const html='<!doctype html><html><head><style>html,body{margin:0;background:white}div{width:100px;height:100px;background:#123456}</style></head><body><div></div></body></html>';
 await writeFile(path.join(website,'index.html'),html);
 await writeFile(path.join(kdir,'manifest.json'),JSON.stringify({id:cloneId,type:'clone',status:'completed',captureId,pages:[{url:source,file:'index.html',width:'390',label:'default'}],states:[]}));
 await writeFile(path.join(cdir,'manifest.json'),JSON.stringify({id:captureId,type:'capture',status:'completed',captures:[{url:source,width:'390',status:'ok',path:rel},{url:source,width:'390',status:'error'}]}));
 await writeFile(path.join(cdir,rel,'meta.json'),JSON.stringify({url:source,label:'default',viewport:{width:390,height:844}}));
 const browser=await chromium.launch();
 try{const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});await page.setContent(html);await page.screenshot({path:path.join(cdir,rel,'screenshot.png'),fullPage:true});}finally{await browser.close();}
 const server=createServer({workspace});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));await rm(workspace,{recursive:true,force:true});});
 const base='http://127.0.0.1:'+server.address().port;
 const api=async(route,body)=>{const res=await fetch(base+route,{method:body?'POST':'GET',headers:{'X-Cloner-Local':'1','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});assert.ok(res.ok,await res.clone().text());return res.json();};
 assert.equal((await api('/api/clones'))[0].id,cloneId);
 const preview=await api('/api/preview',{cloneId});
 assert.notEqual(new URL(preview.url).port,new URL(base).port);
 assert.equal((await fetch(preview.url)).status,200);
 assert.equal((await fetch(preview.url+'manifest.json')).status,404);
 assert.equal((await fetch(preview.url+'api/clones')).status,404);
 assert.equal((await fetch(preview.url,{method:'POST'})).status,405);
 await api('/api/preview/stop',{});
 let j=await api('/api/compare',{cloneId});
 for(let i=0;i<120&&j.status==='running';i++){await new Promise(r=>setTimeout(r,250));j=await api('/api/compare/'+j.id);}
 assert.equal(j.status,'completed',j.error);
 assert.equal(j.report.summary.mainSimilarity,100);
 assert.equal(j.report.summary.passed,1);
 assert.equal(j.report.summary.skipped,1);
 assert.equal(j.report.results[0].changed,0);
 assert.equal((await fetch(base+'/comparison/'+j.id+'/report.html')).status,200);
 assert.equal((await fetch(base+'/comparison/'+j.id+'/images/0001-diff.png')).headers.get('content-type'),'image/png');
 assert.equal((await api('/api/comparisons/'+cloneId))[0].id,j.id);
 assert.match(await readFile(path.join(workspace,j.id,'report.html'),'utf8'),/100\.00%/);
 const restarted=createServer({workspace});await new Promise(r=>restarted.listen(0,'127.0.0.1',r));
 try{const res=await fetch('http://127.0.0.1:'+restarted.address().port+'/api/compare/'+j.id,{headers:{'X-Cloner-Local':'1'}});assert.equal((await res.json()).report.summary.passed,1);}finally{await new Promise(r=>restarted.close(r));}
});
