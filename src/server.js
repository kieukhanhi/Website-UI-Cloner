import http from 'node:http';
import {createExportJobs} from './github-export.js';
import {createReadStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {createPackJobs,workspaceCatalog,getPack} from './pack.js';
import {cleanupPlan,trashWorkspace} from './workspace-cleanup.js';
import { readFile,stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import {createJobs} from './capture.js';
import {createCloneJobs} from './clone.js';
import {createPreviewManager,listClones,safeFile} from './preview.js';
import {createCompareJobs} from './compare.js';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/app.css', ['app.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/scan.js', ['scan.js', 'text/javascript; charset=utf-8']],
  ['/clone.js', ['clone.js', 'text/javascript; charset=utf-8']],
  ['/preview.js', ['preview.js', 'text/javascript; charset=utf-8']],
  ['/pack.js', ['pack.js', 'text/javascript; charset=utf-8']],
  ['/export.js', ['export.js', 'text/javascript; charset=utf-8']]
]);
async function readJson(req){
  let bytes=0;const chunks=[];
  for await(const chunk of req){bytes+=chunk.length;if(bytes>256000)throw new Error('Request too large');chunks.push(chunk);}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function createServer({workspace=fileURLToPath(new URL('../workspace/',import.meta.url))}={}) {
  const previews=createPreviewManager(workspace), compares=createCompareJobs(workspace);
  const clones=createCloneJobs(workspace), packs=createPackJobs(workspace);
  const jobs=createJobs({workspace,blockedOrigin:()=> 'http://127.0.0.1:'+server.address()?.port});
  const exports=createExportJobs(workspace);
  let cleaning=false;
  const active=()=>jobs.isBusy()||clones.isBusy()||compares.isBusy()||packs.isBusy()||exports.isBusy();
  const server=http.createServer(async (req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-src http://127.0.0.1:*; frame-ancestors 'none'");
    const send=(code,type,body)=>{res.writeHead(code,{'Content-Type':type});res.end(req.method==='HEAD'?undefined:body);};
    const reply=(code,data)=>send(code,'application/json; charset=utf-8',JSON.stringify(data));
    const host=req.headers.host||'';
    if(!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host))return reply(403,{error:'Local dashboard only'});
    const route=(req.url||'/').split('?')[0];
    const download=route.match(/^\/package\/([a-f0-9-]{36})\/website\.zip$/);
    if(download&&['GET','HEAD'].includes(req.method)){
      try{
        await getPack(workspace,download[1]);const file=await safeFile(workspace,download[1]+'/website.zip');
        res.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="website-'+download[1]+'.zip"','Content-Length':(await stat(file)).size,'Cross-Origin-Resource-Policy':'same-origin'});
        if(req.method==='HEAD')return res.end();await pipeline(createReadStream(file),res);return;
      }catch{if(!res.headersSent)return reply(404,{error:'Package not found'});res.destroy();return;}
    }
    const reportFile=route.match(/^\/comparison\/([a-f0-9-]{36})\/(report\.html|images\/\d{4,}-(?:original|clone|diff)\.png)$/);
    if(reportFile&&['GET','HEAD'].includes(req.method)){
      try{
        const job=await compares.get(reportFile[1]);
        if(!job?.report)throw Error('No report');
        const file=await safeFile(workspace,reportFile[1]+'/'+reportFile[2]);
        res.setHeader('Cross-Origin-Resource-Policy','same-origin');
        res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'");
        return send(200,reportFile[2].endsWith('.html')?'text/html; charset=utf-8':'image/png',await readFile(file));
      }catch{return reply(404,{error:'Report file not found'});}
    }
    if(route.startsWith('/api/')){
      if(req.headers['x-cloner-local']!=='1'||req.headers.origin&&req.headers.origin!=='http://'+host)return reply(403,{error:'Local dashboard request required'});
      try{
        if(req.method==='POST'){
          if(!String(req.headers['content-type']).startsWith('application/json'))return reply(415,{error:'JSON required'});
          const body=await readJson(req);
          if(route==='/api/workspace/cleanup-plan')return reply(200,await cleanupPlan(workspace,body.ids));
          if(route==='/api/workspace/trash'){
            if(cleaning||active())throw Error('Hãy dừng hoặc chờ các tác vụ hoàn tất trước khi xóa.');
            cleaning=true;
            try{await previews.stop();return reply(200,await trashWorkspace(workspace,body.ids,body.confirmedIds));}finally{cleaning=false;}
          }
          if(cleaning)throw Error('Đang dọn dữ liệu, vui lòng thử lại.');
          if(route==='/api/export/plan')return reply(200,await exports.plan(body));
          if(route==='/api/export')return reply(202,exports.start(body));
          if(route==='/api/pack')return reply(202,packs.start(body));
          if(route==='/api/preview')return reply(200,await previews.start(body.cloneId));
          if(route==='/api/preview/stop')return reply(200,await previews.stop());
          if(route==='/api/compare')return reply(202,compares.start(body));
          const cancelCompare=route.match(/^\/api\/compare\/([a-f0-9-]{36})\/cancel$/);
          if(cancelCompare)return reply(200,compares.cancel(cancelCompare[1]));
          if(route==='/api/clone')return reply(202,clones.start(body.captureId));
          if(route==='/api/scan'||route==='/api/capture')return reply(202,jobs.start(route.slice(5),body));
          const match=route.match(/^\/api\/jobs\/([a-f0-9-]{36})\/command$/);
          if(match)return reply(200,jobs.command(match[1],body));
        }
        if(req.method==='GET'){
          if(route==='/api/exports')return reply(200,await exports.list());
          const exportJob=route.match(/^\/api\/export\/([a-f0-9-]{36})$/);
          if(exportJob){const j=await exports.get(exportJob[1]);return j?reply(200,j):reply(404,{error:'Export not found'});}
          if(route==='/api/workspace')return reply(200,await workspaceCatalog(workspace));
          const packageList=route.match(/^\/api\/packages\/([a-f0-9-]{36})$/);
          if(packageList)return reply(200,await packs.list(packageList[1]));
          const packJob=route.match(/^\/api\/pack\/([a-f0-9-]{36})$/);
          if(packJob){const job=await packs.get(packJob[1]);return job?reply(200,job):reply(404,{error:'Package not found'});}
          if(route==='/api/clones')return reply(200,await listClones(workspace));
          const history=route.match(/^\/api\/comparisons\/([a-f0-9-]{36})$/);
          if(history)return reply(200,await compares.list(history[1]));
          const comparison=route.match(/^\/api\/compare\/([a-f0-9-]{36})$/);
          if(comparison){const job=await compares.get(comparison[1]);return job?reply(200,job):reply(404,{error:'Comparison not found'});}
          if(route==='/api/captures')return reply(200,await clones.list());
          const cloneMatch=route.match(/^\/api\/clone\/([a-f0-9-]{36})$/);
          if(cloneMatch){const job=clones.get(cloneMatch[1]);return job?reply(200,job):reply(404,{error:'Clone job not found'});}
          const match=route.match(/^\/api\/jobs\/([a-f0-9-]{36})$/);
          if(match){const job=jobs.get(match[1]);return job?reply(200,job):reply(404,{error:'Job not found'});}
        }
        return reply(404,{error:'Unknown API route'});
      }catch(e){return reply(400,{error:String(e?.message||e).slice(0,500)});}
    }
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{Allow:'GET, HEAD'});return res.end();}
    if(route==='/health')return reply(200,{ok:true,step:5});
    const asset=assets.get(route);if(!asset)return send(404,'text/plain; charset=utf-8','Not found');
    try{return send(200,asset[1],await readFile(path.join(root,asset[0])));}catch{return send(500,'text/plain; charset=utf-8','Unable to load dashboard');}
  });
  server.on('close',()=>{void previews.stop();});
  return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const port=Number(process.env.PORT||4177);
  if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid PORT');
  const server=createServer();
  server.on('error',err=>{console.error(err.message);process.exitCode=1;});
  server.listen(port,'127.0.0.1',()=>console.log('Website UI Cloner: http://127.0.0.1:'+port));
}
