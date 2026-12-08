import http from 'node:http';
import {readFile,readdir,realpath,stat} from 'node:fs/promises';
import path from 'node:path';

export const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const pagePattern=/^(?:index\.html|(?:pages|states)\/[a-zA-Z0-9_-]+\.html)$/;
export async function safeFile(root,relative){
  if(typeof relative!=='string'||relative.includes('\\')||relative.includes('\0')||relative.split('/').some(s=>!s||s==='.'||s==='..')||path.isAbsolute(relative))throw Error('Invalid file path');
  const base=await realpath(root),file=await realpath(path.join(base,relative)),diff=path.relative(base,file);
  if(!diff||diff==='..'||diff.startsWith('..'+path.sep)||path.isAbsolute(diff)||!(await stat(file)).isFile())throw Error('File outside workspace');
  return file;
}
export async function getManifest(workspace,id,type){
  if(typeof id!=='string'||!idPattern.test(id))throw Error('Invalid job ID');
  const file=await safeFile(workspace,id+'/manifest.json');
  const manifest=JSON.parse(await readFile(file,'utf8'));
  if(manifest.id!==id||manifest.type!==type||manifest.status!=='completed')throw Error('Choose a completed '+type+' job');
  return manifest;
}
export async function listClones(workspace){
  const dirs=await readdir(workspace,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
  const rows=[];
  for(const d of dirs){
    if(!d.isDirectory()||!idPattern.test(d.name))continue;
    try{
      const m=await getManifest(workspace,d.name,'clone');
      if(!Array.isArray(m.pages)||!m.pages.length)continue;
      const pages=m.pages.filter(p=>pagePattern.test(p.file)),states=(m.states||[]).filter(p=>pagePattern.test(p.file));
      rows.push({id:d.name,captureId:m.captureId,name:pages[0]?.url||d.name,pages,states});
    }catch{}
  }
  return rows;
}
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.avif':'image/avif','.svg':'image/svg+xml','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.otf':'font/otf','.eot':'application/vnd.ms-fontobject','.mp4':'video/mp4','.webm':'video/webm','.mp3':'audio/mpeg','.ogg':'audio/ogg','.bin':'application/octet-stream'};
const assetPattern=/^assets\/(?:css\/[a-f0-9]+\.css|js\/ui\.js|media\/[a-f0-9]+\.[a-z0-9]+)$/i;
export async function openPreview(workspace,cloneId){
  const m=await getManifest(workspace,cloneId,'clone');
  const root=path.join(workspace,cloneId,'website');
  const allowed=new Set([...(m.pages||[]),...(m.states||[])].map(p=>p.file).filter(p=>pagePattern.test(p)));
  if(!allowed.has('index.html'))throw Error('Missing clone entry page');
  await safeFile(root,'index.html');
  const server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; media-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-ancestors http://127.0.0.1:* http://localhost:*");
    if(req.headers.host!=='127.0.0.1:'+server.address()?.port){res.writeHead(403);return res.end('Local preview only');}
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end();}
    try{
      const raw=decodeURIComponent((req.url||'/').split('?')[0]),file=raw==='/'?'index.html':raw.slice(1);
      if(!allowed.has(file)&&!assetPattern.test(file))throw Error('Not a preview file');
      const actual=await safeFile(root,file),buffer=await readFile(actual);
      res.writeHead(200,{'Content-Type':mime[path.extname(file).toLowerCase()]||'application/octet-stream'});
      return res.end(req.method==='HEAD'?undefined:buffer);
    }catch{res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});res.end('Not found');}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  return {server,root,manifest:m,url:'http://127.0.0.1:'+server.address().port+'/',async close(){if(server.listening)await new Promise(r=>{server.close(r);server.closeAllConnections();});}};
}
export function createPreviewManager(workspace){
  let current=null,queue=Promise.resolve();
  function serial(fn){const next=queue.then(fn,fn);queue=next.catch(()=>{});return next;}
  return {
    start:id=>serial(async()=>{if(current)await current.close();current=null;current=await openPreview(workspace,id);return {cloneId:id,url:current.url,pages:current.manifest.pages,states:current.manifest.states||[]};}),
    stop:()=>serial(async()=>{if(current)await current.close();current=null;return {ok:true};})
  };
}
