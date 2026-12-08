import {chromium} from 'playwright';
import pixelmatch from 'pixelmatch';
import {PNG} from 'pngjs';
import {mkdir,readFile,writeFile,stat,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {getManifest,safeFile,openPreview,idPattern,pagePattern} from './preview.js';

const MAX_PIXELS=24_000_000;
const heights={'1440':900,'1280':800,'768':1024,'390':844};
const capturePattern=/^captures\/\d{4,}-\d{3,4}$/;
const urlKey=value=>{try{const u=new URL(value);u.hash='';return u.href;}catch{return null;}};
const err=e=>String(e?.message||e).slice(0,400);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
function checkDimensions(w,h){if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>MAX_PIXELS)throw Error('Image exceeds 24 megapixel comparison limit');}
function decode(buffer){
  if(buffer.length<24||buffer.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('Invalid PNG');
  checkDimensions(buffer.readUInt32BE(16),buffer.readUInt32BE(20));
  return PNG.sync.read(buffer);
}
export function comparePng(original,clone,{threshold=0.1}={}){
  if(typeof threshold!=='number'||!Number.isFinite(threshold)||threshold<0||threshold>1)throw Error('Invalid pixel threshold');
  const a=decode(original),b=decode(clone),w=Math.max(a.width,b.width),h=Math.max(a.height,b.height);
  checkDimensions(w,h);
  const ap=new PNG({width:w,height:h}),bp=new PNG({width:w,height:h}),diff=new PNG({width:w,height:h});
  ap.data.fill(255);bp.data.fill(255);
  PNG.bitblt(a,ap,0,0,a.width,a.height,0,0);PNG.bitblt(b,bp,0,0,b.width,b.height,0,0);
  pixelmatch(ap.data,bp.data,diff.data,w,h,{threshold,includeAA:false,diffColor:[220,38,38]});
  const ow=Math.min(a.width,b.width),oh=Math.min(a.height,b.height);
  const ac=new PNG({width:ow,height:oh}),bc=new PNG({width:ow,height:oh});
  PNG.bitblt(a,ac,0,0,ow,oh,0,0);PNG.bitblt(b,bc,0,0,ow,oh,0,0);
  const overlapDiff=pixelmatch(ac.data,bc.data,null,ow,oh,{threshold,includeAA:false});
  const union=a.width*a.height+b.width*b.height-ow*oh,sizeDiff=union-ow*oh;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const inA=x<a.width&&y<a.height,inB=x<b.width&&y<b.height;
    if(inA!==inB){const i=(y*w+x)*4;diff.data[i]=220;diff.data[i+1]=38;diff.data[i+2]=38;diff.data[i+3]=255;}
  }
  const changed=overlapDiff+sizeDiff,similarity=100*(1-changed/union);
  return {originalSize:{width:a.width,height:a.height},cloneSize:{width:b.width,height:b.height},pixels:union,changed,sizeDiff,similarity,diff:PNG.sync.write(diff)};
}
async function originalPng(workspace,captureId,relative){
  const file=await safeFile(workspace,captureId+'/'+relative+'/screenshot.png');
  if((await stat(file)).size>50_000_000)throw Error('Original screenshot exceeds 50 MB');
  return readFile(file);
}
function reportHtml(report){
  const s=report.summary;
  const rows=report.results.map(r=>'<tr><td>'+esc(r.url)+'<br>'+esc(r.file||'')+'</td><td>'+esc(r.width)+'px<br>'+esc(r.label)+' / '+esc(r.kind)+'</td><td>'+esc(r.status)+(r.similarity!==undefined?'<br>'+r.similarity.toFixed(2)+'%':'')+(r.error?'<br>'+esc(r.error):'')+'</td><td>'+esc(r.originalSize? r.originalSize.width+'×'+r.originalSize.height:'—')+' / '+esc(r.cloneSize?r.cloneSize.width+'×'+r.cloneSize.height:'—')+'</td><td>'+esc(r.pageErrors?.join('; ')||'')+' '+esc(r.failedRequests?.join('; ')||'')+' '+esc(r.blockedRequests?.join('; ')||'')+' '+esc(r.brokenLinks?.join('; ')||'')+'</td><td>'+(r.images?Object.entries(r.images).map(([name,file])=>'<a href="'+esc(file)+'">'+esc(name)+'</a> ').join(''):'')+'</td></tr>').join('');
  return '<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Visual Comparison</title><style>body{font:14px system-ui,sans-serif;margin:24px;color:#18243b}table{border-collapse:collapse;width:100%;overflow-wrap:anywhere}th,td{border:1px solid #ccd5e0;padding:10px;text-align:left;vertical-align:top}th{background:#eef2f7}</style><h1>Visual Comparison Report</h1><p>'+esc(report.cloneId)+'</p><p>Default: '+esc(s.mainSimilarity===null?'N/A':s.mainSimilarity.toFixed(2)+'%')+' · '+s.passed+' PASS / '+s.failed+' FAIL / '+s.skipped+' SKIP / '+s.errors+' ERROR. Ngưỡng '+report.target+'%, pixel threshold '+report.threshold+'.</p><p>So sánh với screenshot CAPTURE đã lưu. Điểm mặc định tính theo tổng pixel; snapshot trạng thái thủ công đánh giá riêng. Không phải chứng nhận chức năng hay UX. Pixel ngoài kích thước chung tính là sai lệch.</p><table><thead><tr><th>Trang</th><th>Viewport / State</th><th>Kết quả</th><th>Ảnh gốc / Clone</th><th>Lỗi kiểm tra</th><th>Ảnh</th></tr></thead><tbody>'+rows+'</tbody></table></html>';
}
export async function compareClone(workspace,cloneId,{id=randomUUID(),threshold=0.1,target=98,onProgress=()=>{},isCancelled=()=>false}={}){
  if(!idPattern.test(id)||typeof threshold!=='number'||threshold<0||threshold>1||!Number.isFinite(threshold)||typeof target!=='number'||target<0||target>100||!Number.isFinite(target))throw Error('Invalid comparison settings');
  const clone=await getManifest(workspace,cloneId,'clone'),capture=await getManifest(workspace,clone.captureId,'capture');
  if(!Array.isArray(capture.captures)||!Array.isArray(clone.pages))throw Error('Invalid capture/clone manifest');
  const dir=path.join(workspace,id),imagesDir=path.join(dir,'images');
  await mkdir(imagesDir,{recursive:true});
  const results=[],items=capture.captures.slice(0,5000);
  let preview,browser;
  try{
    preview=await openPreview(workspace,cloneId);browser=await chromium.launch();
    for(let index=0;index<items.length;index++){
      if(isCancelled())break;
      const item=items[index],r={url:item.url,width:String(item.width||''),label:'default',kind:'main',status:'skip'};
      let context;
      try{
        if(!capturePattern.test(item.path||'')||!['ok','partial'].includes(item.status)){r.error='Capture unsuccessful';continue;}
        const meta=JSON.parse(await readFile(await safeFile(workspace,clone.captureId+'/'+item.path+'/meta.json'),'utf8'));
        const source=urlKey(meta.url||item.url);r.url=source||item.url;r.label=meta.label||'default';
        const main=clone.pages.find(p=>urlKey(p.url)===source);
        const alternate=(clone.states||[]).find(p=>urlKey(p.url)===source&&p.file.endsWith('-'+item.path.split('/').pop()+'.html'));
        const manual=r.label!=='default';r.kind=manual?'state':'main';
        const chosen=manual?(alternate||(main?.label===r.label?main:null)):main;
        if(!chosen||!pagePattern.test(chosen.file)){r.error='No corresponding clone page/state';continue;}
        r.file=chosen.file;
        let original;try{original=await originalPng(workspace,clone.captureId,item.path);}catch(e){r.error='Original screenshot unavailable: '+err(e);continue;}
        const a=decode(original);
        const width=Number(meta.viewport?.width||item.width),height=Number(meta.viewport?.height||heights[item.width]||844);
        if(!Number.isInteger(width)||!Number.isInteger(height)||width<200||width>3840||height<200||height>3000)throw Error('Invalid captured viewport');
        r.width=width;r.height=height;
        context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block',acceptDownloads:false});
        const blocked=[],failed=[],pageErrors=[],broken=new Set(),origin=new URL(preview.url).origin;
        await context.route('**/*',route=>{
          const q=route.request();if(new URL(q.url()).origin!==origin||!['GET','HEAD'].includes(q.method())){if(blocked.length<20)blocked.push(q.url());return route.abort();}
          return route.continue();
        });
        await context.addInitScript(()=>{window.__CLONER_COMPARE__=true;});
        await context.routeWebSocket('**/*',ws=>ws.close());
        const page=await context.newPage();
        page.on('pageerror',e=>{if(pageErrors.length<20)pageErrors.push(err(e));});
        page.on('requestfailed',q=>{if(failed.length<30)failed.push(q.url()+' '+(q.failure()?.errorText||''));});
        page.on('response',res=>{if(res.status()>=400&&failed.length<30)failed.push(res.status()+' '+res.url());});
        const response=await page.goto(new URL(chosen.file,preview.url).href,{waitUntil:'load',timeout:25000});
        if(!response?.ok())throw Error('Clone page could not be loaded');
        await page.evaluate(()=>Promise.race([document.fonts?.ready||Promise.resolve(),new Promise(r=>setTimeout(r,3000))]));
        await page.waitForTimeout(250);
        const doc=await page.evaluate(()=>({width:Math.max(innerWidth,document.documentElement.scrollWidth,document.body?.scrollWidth||0),height:Math.max(innerHeight,document.documentElement.scrollHeight,document.body?.scrollHeight||0)}));
        checkDimensions(Math.max(doc.width,a.width),Math.max(doc.height,a.height));
        const shot=await page.screenshot({fullPage:true,timeout:20000});
        const {diff,...numbers}=comparePng(original,shot,{threshold});
        const name=String(index+1).padStart(4,'0'),imgs={original:'images/'+name+'-original.png',clone:'images/'+name+'-clone.png',diff:'images/'+name+'-diff.png'};
        await Promise.all([[imgs.original,original],[imgs.clone,shot],[imgs.diff,diff]].map(([file,buffer])=>writeFile(path.join(dir,file),buffer)));
        const links=await page.locator('a[href],area[href]').evaluateAll(els=>els.slice(0,3000).map(e=>({href:e.href,disabled:e.hasAttribute('data-clone-unmapped')})));
        for(const link of links){
          if(broken.size>=30)break;if(link.disabled)continue;
          try{const u=new URL(link.href);if(u.origin!==origin){broken.add(link.href);continue;}
            const file=decodeURIComponent(u.pathname.slice(1))||'index.html';if(!pagePattern.test(file))throw Error('Invalid link');
            await safeFile(preview.root,file);
            if(u.hash&&u.pathname===new URL(page.url()).pathname){
              const exists=await page.evaluate(h=>!!document.getElementById(h)||!!document.getElementsByName(h).length,decodeURIComponent(u.hash.slice(1)));
              if(!exists)broken.add(link.href);
            }
          }catch{broken.add(link.href);}
        }
        Object.assign(r,numbers,{images:imgs,status:numbers.similarity>=target?'pass':'fail',pageErrors,failedRequests:failed,blockedRequests:blocked,brokenLinks:[...broken]});
      }catch(e){r.status='error';r.error=err(e);}
      finally{if(context)await context.close();results.push(r);onProgress(results.length,items.length);}
    }
  }finally{if(browser)await browser.close();if(preview)await preview.close();}
  const main=results.filter(r=>r.kind==='main'&&typeof r.similarity==='number'),pixels=main.reduce((s,r)=>s+r.pixels,0),changed=main.reduce((s,r)=>s+r.changed,0);
  const summary={total:items.length,processed:results.length,passed:results.filter(r=>r.status==='pass').length,failed:results.filter(r=>r.status==='fail').length,skipped:results.filter(r=>r.status==='skip').length,errors:results.filter(r=>r.status==='error').length,mainSimilarity:pixels?100*(1-changed/pixels):null,mainCompared:main.length,stateCompared:results.filter(r=>r.kind==='state'&&typeof r.similarity==='number').length,technicalIssues:results.filter(r=>r.pageErrors?.length||r.failedRequests?.length||r.blockedRequests?.length||r.brokenLinks?.length).length};
  const report={id,type:'compare',status:isCancelled()?'cancelled':'completed',cloneId,captureId:clone.captureId,folder:dir,threshold,target,summary,results};
  await writeFile(path.join(dir,'report.json'),JSON.stringify(report,null,2),'utf8');
  await writeFile(path.join(dir,'report.html'),reportHtml(report),'utf8');
  return report;
}
export function createCompareJobs(workspace){
  const jobs=new Map();
  return {
    isBusy:()=>[...jobs.values()].some(j=>j.status==='running'),
    start(body){
      if(!body||typeof body.cloneId!=='string'||!idPattern.test(body.cloneId))throw Error('Invalid clone ID');
      if([...jobs.values()].some(j=>j.status==='running'))throw Error('A COMPARE job is already running');
      const id=randomUUID(),j={id,status:'running',done:0,total:0,cancel:false};jobs.set(id,j);
      void compareClone(workspace,body.cloneId,{id,threshold:body.threshold??0.1,target:body.target??98,onProgress:(done,total)=>Object.assign(j,{done,total}),isCancelled:()=>j.cancel}).then(report=>Object.assign(j,{status:report.status,report})).catch(e=>Object.assign(j,{status:'failed',error:err(e)}));
      return j;
    },
    async get(id){if(jobs.has(id))return jobs.get(id);if(!idPattern.test(id))return null;try{const report=JSON.parse(await readFile(await safeFile(workspace,id+'/report.json'),'utf8'));if(report.id!==id||report.type!=='compare')return null;return {id,status:report.status,done:report.summary.processed,total:report.summary.total,report};}catch{return null;}},
    cancel(id){const j=jobs.get(id);if(!j||j.status!=='running')throw Error('Compare job not running');j.cancel=true;return j;},
    async list(cloneId){
      if(!idPattern.test(String(cloneId)))throw Error('Invalid clone ID');
      const dirs=await readdir(workspace,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
      const rows=[];
      for(const d of dirs){if(!d.isDirectory()||!idPattern.test(d.name))continue;try{const report=JSON.parse(await readFile(await safeFile(workspace,d.name+'/report.json'),'utf8'));if(report.id===d.name&&report.type==='compare'&&report.cloneId===cloneId)rows.push({id:d.name,status:report.status,summary:report.summary});}catch{}}
      return rows;
    }
  };
}
