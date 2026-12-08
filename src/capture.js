import {chromium} from 'playwright';
import {captureSliders} from './slider.js';
import {mkdir, writeFile} from 'node:fs/promises';
import {randomUUID, createHash} from 'node:crypto';
import path from 'node:path';

const widths = {'1440':900,'1280':800,'768':1024,'390':844};
const fields = ['dom','assets','interactions','screenshots'];
const risky = /(?:^|\/)(?:logout|log-out|signout|sign-out|delete|remove|destroy|unsubscribe|checkout|purchase|reset-password)(?:\/|$)/i;
export function cleanUrl(value, base) {
  const u = new URL(value, base);
  if (!['http:','https:'].includes(u.protocol) || u.username || u.password) throw new Error('Invalid HTTP(S) URL');
  u.hash = '';
  if (risky.test(u.pathname) || [...u.searchParams.keys()].some(k=>/^(?:token|access_token|session|password|auth|code|signature|api_key|apikey)$/i.test(k)) || [...u.searchParams].some(([k,v])=>/^(?:action|do|task)$/i.test(k) && /delete|logout|remove|purchase|checkout/i.test(v))) throw new Error('Excluded sensitive or action URL');
  return u.href;
}
export function validateConfig(p) {
  if (!p || typeof p !== 'object') throw new Error('Missing project');
  const url=cleanUrl(p.url), origin=new URL(url).origin;
  if (!['single','list','all'].includes(p.scope)||!['auto','manual'].includes(p.mode)) throw new Error('Invalid scope or mode');
  if (!Number.isInteger(p.limit)||p.limit<1||p.limit>500||!Number.isInteger(p.depth)||p.depth<0||p.depth>10) throw new Error('Invalid limits');
  const viewport=[...new Set(Array.isArray(p.viewport)?p.viewport:[])];
  const capture=[...new Set(Array.isArray(p.capture)?p.capture:[])];
  if(!viewport.length||viewport.some(w=>!Object.hasOwn(widths,w))||!capture.length||capture.some(v=>!fields.includes(v))) throw new Error('Invalid capture settings');
  const urls=p.scope==='list'?[...new Set((Array.isArray(p.urls)?p.urls:[]).map(v=>cleanUrl(v)))]:[];
  if(p.scope==='list'&&(!urls.length||urls.length>p.limit||urls.some(v=>new URL(v).origin!==origin))) throw new Error('URL list must be within origin and page limit');
  return {projectId:typeof p.id==='string'&&/^[a-f0-9-]{36}$/i.test(p.id)?p.id:null,name:String(p.name||'Project').slice(0,80),url,origin,scope:p.scope,mode:p.mode,limit:p.limit,depth:p.depth,viewport,capture,urls};
}
const pause = ms=>new Promise(r=>setTimeout(r,ms));
const json = (file,value)=>writeFile(file, JSON.stringify(value,null,2),'utf8');
const safeError = e=>String(e?.message||e).slice(0,500);
function internal(value,config,base=config.url) {
  try {const u=cleanUrl(value,base);return new URL(u).origin===config.origin?u:null;} catch{return null;}
}
async function contextFor(browser,config,width,job,blockedOrigin,manual=false) {
  const context=await browser.newContext({viewport:{width:Number(width),height:widths[width]},serviceWorkers:'block',acceptDownloads:false});
  await context.route('**/*',async route=>{
    const request=route.request();
    let u;try{u=new URL(request.url());}catch{return route.abort();}
    if(!['http:','https:'].includes(u.protocol)||u.origin===blockedOrigin||u.username||u.password) return route.abort();
    if(!['GET','HEAD'].includes(request.method()) && !(manual&&job.loginAllowed&&request.method()==='POST'&&u.origin===config.origin)) return route.abort();
    if(request.isNavigationRequest() && request.resourceType()==='document' && u.origin!==config.origin) return route.abort();
    if(request.isNavigationRequest() && request.resourceType()==='document' && !internal(u.href,config)) return route.abort();
    return route.continue();
  });
  await context.routeWebSocket('**/*',ws=>ws.close());
  return context;
}
async function visit(page,url) {
  const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:25000});
  if(!response||response.status()>=400) throw new Error('HTTP '+(response?.status()||'no response'));
  await page.waitForLoadState('load',{timeout:7000}).catch(()=>{});
  await page.evaluate(()=>Promise.race([document.fonts?.ready||Promise.resolve(),new Promise(r=>setTimeout(r,3000))])).catch(()=>{});
  return response;
}
async function discover(browser,job,blockedOrigin) {
  const c=job.config, context=await contextFor(browser,c,c.viewport[0],job,blockedOrigin);
  try {
    const page=await context.newPage(), queue=[], seen=new Set();
    function add(value,depth,source,base) {
      const url=internal(value,c,base);
      if(!url||seen.has(url)||depth>c.depth||seen.size>=c.limit)return;
      seen.add(url);queue.push({url,depth,source});
    }
    if(c.scope==='list')c.urls.forEach(u=>add(u,0,'list'));
    else add(c.url,0,'seed');
    if(c.scope==='all'&&c.depth>0&&c.limit>1){
      const maps=[new URL('/sitemap.xml',c.origin).href], checked=new Set();
      // Same-origin sitemap indexes, bounded; no arbitrary XML/entity parser.
      while(maps.length&&checked.size<8&&seen.size<c.limit&&!job.cancel){
        const u=maps.shift();if(checked.has(u))continue;checked.add(u);
        try{
          const response=await page.goto(u,{waitUntil:'domcontentloaded',timeout:10000});
          if(!response||!response.ok())continue;
          const raw=await response.text();if(raw.length>2_000_000)continue;
          const index=/<(?:\w+:)?sitemapindex\b/i.test(raw);
          for(const m of raw.matchAll(/<(?:\w+:)?loc\b[^>]*>([\s\S]*?)<\/(?:\w+:)?loc>/gi)){
            const v=m[1].trim().replace(/&amp;/g,'&'), target=internal(v,c);
            if(!target)continue;
            if(index){if(maps.length<20)maps.push(target);}else add(target,1,'sitemap');
          }
        }catch{/* sitemap optional */}
      }
    }
    while(queue.length&&!job.cancel){
      const item=queue.shift(), row={...item,status:'ok',title:''};
      try{
        await visit(page,item.url);
        row.finalUrl=page.url();row.title=(await page.title()).slice(0,200);
        if(c.scope==='all'&&item.depth<c.depth){
          const links=await page.locator('a[href]').evaluateAll(els=>els.slice(0,3000).map(a=>a.href));
          for(const link of links)add(link,item.depth+1,'link',page.url());
        }
      }catch(e){row.status='error';row.error=safeError(e);}
      job.pages.push(row);job.progress={done:job.pages.length,total:job.pages.length+queue.length};
      await pause(200);
    }
  }finally{await context.close();}
}
function assetsFor(page,job,folder) {
  const pending=new Set(), rows=[], hashes=new Set(), seen=new Set();
  const config=job.config;
  const handler=response=>{
    const task=(async()=>{
      try{
        if(!response.ok())return;
        const type=response.request().resourceType(), mime=(response.headers()['content-type']||'').split(';')[0].toLowerCase();
        const isStyle=type==='stylesheet'||mime==='text/css';
        const isScript=type==='script'||/javascript|ecmascript/.test(mime);
        const isAsset=['image','font','media'].includes(type)||/^(image|font|video|audio)\//.test(mime);
        if(!(isStyle&&config.capture.includes('dom')||isScript&&config.capture.includes('interactions')||isAsset&&config.capture.includes('assets')))return;
        const url=response.url();
        if(seen.has(url)||rows.length>=1000)return;seen.add(url);
        const length=Number(response.headers()['content-length']||0);
        if(length>5_000_000||job.assetBytes>=150_000_000){rows.push({url,mime,status:'size-limit'});return;}
        const body=await response.body();
        if(body.length>5_000_000||job.assetBytes+body.length>150_000_000){rows.push({url,mime,status:'size-limit'});return;}
        const hash=createHash('sha256').update(body).digest('hex');
        const ext=({ 'text/css':'.css','application/javascript':'.js','text/javascript':'.js','image/png':'.png','image/jpeg':'.jpg','image/webp':'.webp','image/svg+xml':'.svg','image/gif':'.gif','font/woff2':'.woff2','font/woff':'.woff','video/mp4':'.mp4'})[mime]||'.bin';
        const filename=hash+ext;
        if(!hashes.has(filename)){hashes.add(filename);job.assetBytes+=body.length;await writeFile(path.join(folder,filename),body);}
        rows.push({url,mime,type,file:'assets/'+filename,bytes:body.length,status:'ok'});
      }catch(e){if(rows.length<1000)rows.push({url:response.url(),status:'error',error:safeError(e)});}
    })();
    pending.add(task);task.finally(()=>pending.delete(task));
  };
  page.on('response',handler);
  return {rows,async drain(){await Promise.allSettled([...pending]);},async close(){page.off('response',handler);await Promise.allSettled([...pending]);}};
}
async function snapshot(page,response,job,dir,label,assetRows,sliderData=null) {
  const c=job.config;
  await mkdir(dir,{recursive:true});
  const meta={url:page.url(),title:await page.title(),viewport:page.viewportSize(),label,time:new Date().toISOString(),errors:[]};
  async function save(name,fn){try{await fn();}catch(e){meta.errors.push({file:name,error:safeError(e)});}}
  if(sliderData)await save('sliders.json',()=>json(path.join(dir,'sliders.json'),sliderData));
  if(c.capture.includes('dom')){
    if(response)await save('original.html',async()=>{const raw=await response.body();if(raw.length>10_000_000)throw new Error('HTML exceeds limit');await writeFile(path.join(dir,'original.html'),raw);});
    await save('dom.html',async()=>{const html=await page.evaluate(()=>{
      const root=document.documentElement.cloneNode(true);
      root.querySelectorAll('input').forEach(el=>el.removeAttribute('value'));
      root.querySelectorAll('textarea').forEach(el=>el.textContent='');
      return '<!doctype html>\n'+root.outerHTML;
    });await writeFile(path.join(dir,'dom.html'),html);});
    await save('styles.json',async()=>json(path.join(dir,'styles.json'),await page.evaluate(()=>{
      const props=['display','position','box-sizing','width','height','min-width','max-width','margin','padding','gap','flex','flex-direction','justify-content','align-items','grid-template-columns','color','background','background-image','font-family','font-size','font-weight','line-height','letter-spacing','border','border-radius','box-shadow','opacity','overflow','transform','transition','animation','z-index','object-fit','text-align'];
      const nodes=[...document.querySelectorAll('body,body *')], elements=nodes.slice(0,8000).map((el,index)=>{
        const r=el.getBoundingClientRect(),style=getComputedStyle(el);
        const pick=s=>Object.fromEntries(props.map(k=>[k,s.getPropertyValue(k)]));
        const pseudo={};for(const name of ['::before','::after']){const s=getComputedStyle(el,name);if(s.content!=='none'&&s.content!=='normal')pseudo[name]={content:s.content,...pick(s)};}
        return {index,tag:el.tagName,id:el.id,className:el.getAttribute('class'),rect:{x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height},styles:pick(style),pseudo};
      });
      const root=getComputedStyle(document.documentElement),variables={};for(const k of root)if(k.startsWith('--'))variables[k]=root.getPropertyValue(k);
      const sheets=[...document.styleSheets].map(s=>{try{return {href:s.href,rules:[...s.cssRules].map(r=>r.cssText).join('\n').slice(0,2_000_000)};}catch{return {href:s.href,unreadable:true};}});
      return {totalElements:nodes.length,truncated:nodes.length>8000,elements,variables,sheets};
    })));
  }
  if(c.capture.includes('interactions'))await save('interactions.json',async()=>json(path.join(dir,'interactions.json'),await page.evaluate(()=>[...document.querySelectorAll('a[href],button,[role=button],[role=tab],[aria-expanded],details,select,[data-toggle],[data-bs-toggle]')].slice(0,2000).map(el=>({tag:el.tagName,id:el.id,role:el.getAttribute('role'),text:(el.innerText||'').trim().slice(0,120),href:el.getAttribute('href'),expanded:el.getAttribute('aria-expanded'),controls:el.getAttribute('aria-controls'),toggle:el.getAttribute('data-toggle')||el.getAttribute('data-bs-toggle')})))));
  if(c.capture.includes('screenshots'))await save('screenshot.png',()=>page.screenshot({path:path.join(dir,'screenshot.png'),fullPage:true,timeout:20000}));
  await json(path.join(dir,'assets.json'),assetRows);
  await json(path.join(dir,'meta.json'),meta);
  return meta;
}
async function captureAuto(browser,job,blockedOrigin) {
  const c=job.config;
  for(const url of job.targets)for(const width of c.viewport){
    if(job.cancel)return;
    const context=await contextFor(browser,c,width,job,blockedOrigin);
    const rel='captures/'+String(job.captures.length+1).padStart(4,'0')+'-'+width;
    const dir=path.join(job.folder,rel);
    try{
      const page=await context.newPage(), assets=assetsFor(page,job,path.join(job.folder,'assets'));
      try{
        const response=await visit(page,url);
        // Trigger lazy loading without clicking controls or submitting forms.
        await page.evaluate(async()=>{const max=Math.min(document.documentElement.scrollHeight,30000);for(let y=0;y<max;y+=Math.max(innerHeight,500)){scrollTo(0,y);await new Promise(r=>setTimeout(r,50));}scrollTo(0,0);});
        let sliderData=null;
        if(c.capture.includes('dom')){try{const preload=await captureSliders(page,{preload:c.capture.includes('assets')});sliderData=await captureSliders(page,{preload:false});sliderData.requestedImages=preload.requestedImages;sliderData.limited=preload.limited;}catch(e){sliderData={sliders:[],error:safeError(e)};}}
        await pause(250);await assets.close();
        const meta=await snapshot(page,response,job,dir,'default',assets.rows,sliderData);
        job.captures.push({url,width,path:rel,status:meta.errors.length?'partial':'ok',errors:meta.errors});
      }finally{await assets.close();}
    }catch(e){job.captures.push({url,width,status:'error',error:safeError(e)});}
    finally{await context.close();}
    job.progress={done:job.captures.length,total:job.targets.length*c.viewport.length};
    await pause(200);
  }
}
async function captureManual(browser,job,blockedOrigin) {
  const c=job.config,context=await contextFor(browser,c,c.viewport[0],job,blockedOrigin,true);
  try{
    let page=await context.newPage(), assets=assetsFor(page,job,path.join(job.folder,'assets'));
    let initialResponse=null;
    try{initialResponse=await visit(page,job.targets[0]);}catch(e){job.message=safeError(e);}
    job.manualReady=true;job.message='Browser opened. Navigate manually, capture state, then finish.';
    while(!job.cancel&&!job.finish&&!page.isClosed()){
      if(job.command){
        const command=job.command;job.command=null;job.busy=true;
        try{
          if(command.type==='width'){await page.setViewportSize({width:Number(command.width),height:widths[command.width]});}
          if(command.type==='navigate'){initialResponse=await visit(page,command.url);}
          if(command.type==='snapshot'){
            if(!internal(page.url(),c)||job.captures.length>=c.limit*c.viewport.length*10)throw new Error('Page outside scope or capture limit reached');
            const width=String(page.viewportSize().width),rel='captures/'+String(job.captures.length+1).padStart(4,'0')+'-'+width;
            // Take live DOM, not a fresh navigation: preserve the current menu/modal state.
            let sliderData=null;
            if(c.capture.includes('dom')){try{const preload=await captureSliders(page,{preload:c.capture.includes('assets')});sliderData=await captureSliders(page,{preload:false});sliderData.requestedImages=preload.requestedImages;sliderData.limited=preload.limited;}catch(e){sliderData={sliders:[],error:safeError(e)};}}
            await assets.drain();
            const meta=await snapshot(page,initialResponse?.url()===page.url()?initialResponse:null,job,path.join(job.folder,rel),command.label,assets.rows.slice(),sliderData);
            job.captures.push({url:page.url(),width,path:rel,status:meta.errors.length?'partial':'ok',errors:meta.errors});job.progress={done:job.captures.length,total:null};
          }
        }catch(e){job.message=safeError(e);}
        finally{job.busy=false;}
      }
      await pause(150);
    }
    await assets.close();
  }finally{job.manualReady=false;await context.close();}
}
export function createJobs({workspace,blockedOrigin}) {
  const jobs=new Map();
  const publicJob=j=>({id:j.id,type:j.type,status:j.status,progress:j.progress,pages:j.pages,captures:j.captures,folder:j.folder,message:j.message,manualReady:!!j.manualReady,busy:!!j.busy,loginAllowed:!!j.loginAllowed,assetBytes:j.assetBytes});
  async function run(job){
    let browser;
    try{
      await mkdir(path.join(job.folder,'assets'),{recursive:true});
      browser=await chromium.launch({headless:!(job.type==='capture'&&job.config.mode==='manual')});
      if(job.type==='scan')await discover(browser,job,blockedOrigin());
      else if(job.config.mode==='manual')await captureManual(browser,job,blockedOrigin());
      else await captureAuto(browser,job,blockedOrigin());
      job.saving=true;job.status=job.cancel?'cancelled':'completed';
    }catch(e){job.saving=true;job.status=job.cancel?'cancelled':'failed';job.message=safeError(e);}
    finally{
      if(browser)await browser.close().catch(()=>{});
      try{await json(path.join(job.folder,'manifest.json'),{...publicJob(job),config:job.config});}
      catch(e){job.status='failed';job.message='Cannot save manifest: '+safeError(e);}
      job.manualReady=false;job.saving=false;
    }
  }
  function start(type,payload){
    if([...jobs.values()].some(j=>j.status==='running'))throw new Error('A job is already running');
    if(!['scan','capture'].includes(type))throw new Error('Invalid job type');
    const config=validateConfig(payload.project), id=randomUUID();
    if(new URL(config.url).origin===blockedOrigin())throw new Error('Cannot scan the cloner dashboard');
    let targets=[];
    if(type==='capture'){
      targets=[...new Set((Array.isArray(payload.targets)?payload.targets:[]).map(v=>internal(v,config)))];
      const allowed=config.scope==='single'?[config.url]:config.scope==='list'?config.urls:null;
      if(!targets.length||targets.includes(null)||targets.length>config.limit||allowed&&targets.some(v=>!allowed.includes(v)))throw new Error('Invalid capture target list');
    }
    const job={id,type,config,targets,folder:path.join(workspace,id),status:'running',progress:{done:0,total:null},pages:[],captures:[],assetBytes:0,cancel:false,message:'',loginAllowed:false};
    jobs.set(id,job);void run(job);return publicJob(job);
  }
  function command(id,body){
    const job=jobs.get(id);if(!job||job.status!=='running')throw new Error('Job not running');
    if(body.type==='cancel'){job.cancel=true;job.loginAllowed=false;return publicJob(job);}
    if(!job.manualReady||job.busy||job.command)throw new Error('Manual browser not ready or busy');
    if(body.type==='finish'){job.finish=true;job.loginAllowed=false;}
    else if(body.type==='login'){job.loginAllowed=body.enabled===true;}
    else if(body.type==='snapshot'){job.command={type:'snapshot',label:String(body.label||'manual').slice(0,80)};}
    else if(body.type==='width'&&job.config.viewport.includes(String(body.width))){job.command={type:'width',width:String(body.width)};}
    else if(body.type==='navigate'&&job.targets.includes(internal(body.url,job.config))){job.command={type:'navigate',url:internal(body.url,job.config)};}
    else throw new Error('Invalid manual command');
    return publicJob(job);
  }
  return {start,command,isBusy:()=>[...jobs.values()].some(j=>j.status==='running'||j.saving),get:id=>jobs.has(id)?publicJob(jobs.get(id)):null};
}
