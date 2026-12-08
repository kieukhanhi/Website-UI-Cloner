import archiver from 'archiver';
import {createWriteStream} from 'node:fs';
import {mkdir,readdir,readFile,writeFile,stat,realpath,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {idPattern,pagePattern,safeFile,getManifest} from './preview.js';
const assetPattern=/^assets\/(?:css\/[a-f0-9]+\.css|js\/ui\.js|media\/[a-f0-9]+\.[a-z0-9]+)$/i;
const imagePattern=/^images\/\d{4,}-(?:original|clone|diff)\.png$/;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const readJson=async(root,file)=>JSON.parse(await readFile(await safeFile(root,file),'utf8'));
const dirs=async workspace=>(await readdir(workspace,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e;})).filter(d=>d.isDirectory()&&idPattern.test(d.name)).map(d=>d.name);
export async function getPack(workspace,id){
 const m=await getManifest(workspace,id,'pack');if(m.file!=='website.zip')throw Error('Invalid package manifest');return m;
}
export async function listPackages(workspace,cloneId){
 if(typeof cloneId!=='string'||!idPattern.test(cloneId))throw Error('Invalid clone ID');
 const list=[];for(const id of await dirs(workspace)){try{const m=await getPack(workspace,id);if(m.cloneId===cloneId){await safeFile(workspace,id+'/website.zip');list.push(m);}}catch{}}
 return list.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
}
export async function workspaceCatalog(workspace){
 const rows=[],reports=[],packs=[];
 for(const id of await dirs(workspace)){
  try{const m=await readJson(workspace,id+'/manifest.json');if(m.id!==id)continue;
   if(['scan','capture','clone'].includes(m.type))rows.push({id,type:m.type,status:m.status,config:m.config?{name:m.config.name,url:m.config.url,projectId:m.config.projectId||null}:null,captureId:m.captureId||null,count:m.type==='scan'?(m.pages||[]).length:m.type==='capture'?(m.captures||[]).length:(m.pages||[]).length});
   if(m.type==='pack'&&m.status==='completed')packs.push({id,cloneId:m.cloneId,bytes:m.bytes,createdAt:m.createdAt});
  }catch{}
  try{const r=await readJson(workspace,id+'/report.json');if(r.type==='compare'&&r.id===id)reports.push({id,cloneId:r.cloneId,status:r.status,similarity:r.summary?.mainSimilarity??null});}catch{}
 }
 const groups=new Map(),byCapture=new Map(),byClone=new Map();
 function group(key,c){if(!groups.has(key))groups.set(key,{key,name:c?.name||'Chưa xác định',url:c?.url||'',projectId:c?.projectId||null,scans:[],captures:[],clones:[]});return groups.get(key);}
 for(const r of rows.filter(r=>r.type!=='clone')){
  const c=r.config||{},key=c.projectId?'id:'+c.projectId:'legacy:'+JSON.stringify([c.name,c.url]),g=group(key,c);
  (r.type==='scan'?g.scans:g.captures).push({id:r.id,status:r.status,count:r.count});if(r.type==='capture')byCapture.set(r.id,g);
 }
 for(const r of rows.filter(r=>r.type==='clone')){
  const g=byCapture.get(r.captureId)||group('orphan:'+r.id,null),c={id:r.id,status:r.status,count:r.count,captureId:r.captureId,comparisons:[],packages:[]};g.clones.push(c);byClone.set(r.id,c);
 }
 for(const r of reports)byClone.get(r.cloneId)?.comparisons.push(r);
 for(const r of packs)byClone.get(r.cloneId)?.packages.push(r);
 return [...groups.values()];
}
function htmlReport(s,clone,comparison,detail){
 const rows=(clone.pages||[]).map(p=>'<tr><td>'+esc(p.file)+'</td><td>'+esc(p.url)+'</td><td>'+esc(p.width)+'</td></tr>').join('');
 const warnings=(clone.warnings||[]).map(w=>'<li>'+esc(w.type)+': '+esc(w.detail)+' — '+esc(w.page)+'</li>').join('');
 const compare=comparison?'<p>COMPARE: '+esc(comparison.summary?.mainSimilarity==null?'N/A':comparison.summary.mainSimilarity.toFixed(2)+'%')+' — '+esc(comparison.summary?.passed)+' PASS / '+esc(comparison.summary?.failed)+' FAIL / '+esc(comparison.summary?.skipped)+' SKIP / '+esc(comparison.summary?.errors)+' ERROR.</p><p><a href="comparison/report.html">Chi tiết so sánh</a></p>':'<p>Không đóng gói báo cáo COMPARE.</p>';
 return '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Website UI Cloner - PACK</title><style>body{font:15px system-ui,sans-serif;max-width:1100px;margin:24px auto;padding:0 16px;color:#17243b}table{border-collapse:collapse;width:100%;overflow-wrap:anywhere}td,th{padding:9px;border:1px solid #ccd5e0;text-align:left}th{background:#edf2f7}li{overflow-wrap:anywhere}</style></head><body><h1>Báo cáo đóng gói</h1><p>'+esc(s.id)+' · '+esc(s.createdAt)+'</p><p>'+s.pages+' trang · '+s.states+' trạng thái · '+s.files+' file website · '+s.warnings+' cảnh báo.</p>'+compare+(detail?'<h2>Danh sách trang</h2><table><thead><tr><th>File</th><th>URL nguồn</th><th>Viewport</th></tr></thead><tbody>'+rows+'</tbody></table><h2>Cảnh báo CLONE</h2><ul>'+warnings+'</ul>':'<p>Chi tiết URL và cảnh báo không được chọn.</p>')+'<p>Không xác nhận mọi tương tác hoặc quyền sử dụng nội dung. Không công khai dữ liệu riêng tư.</p></body></html>';
}
async function collect(root,sub=''){
 const here=path.join(root,sub),out=[],base=await realpath(root),actual=await realpath(here),rel=path.relative(base,actual);
 if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('Directory outside website');
 for(const d of await readdir(here,{withFileTypes:true})){
  const name=sub?sub+'/'+d.name:d.name;if(d.isSymbolicLink())continue;
  if(d.isDirectory()&&['pages','states','assets','assets/css','assets/js','assets/media'].includes(name))out.push(...await collect(root,name));
  else if(d.isFile()&&(pagePattern.test(name)||assetPattern.test(name)))out.push(name);
 }
 return out.sort();
}
export async function packClone(workspace,body,{id=randomUUID(),onProgress=()=>{}}={}){
 if(!body||body.confirmed!==true)throw Error('Confirm authorization and review of sensitive content before PACK');
 if(!idPattern.test(id))throw Error('Invalid package ID');
 const clone=await getManifest(workspace,body.cloneId,'clone'),root=path.join(workspace,clone.id,'website');
 let comparison=null;
 if(body.compareId){
  if(typeof body.compareId!=='string'||!idPattern.test(body.compareId)||body.includeReport!==true)throw Error('Invalid comparison selection');
  comparison=await readJson(workspace,body.compareId+'/report.json');
  if(comparison.id!==body.compareId||comparison.cloneId!==clone.id||comparison.type!=='compare'||comparison.status!=='completed')throw Error('Comparison must be completed and belong to this clone');
 }
 const names=await collect(root);if(!names.includes('index.html'))throw Error('Missing index.html');
 for(const p of [...(clone.pages||[]),...(clone.states||[])])if(!names.includes(p.file))throw Error('Missing generated page: '+p.file);
 const entries=[],seen=new Set();let total=0;
 async function add(base,file,dest){
  if(seen.has(dest))return;const actual=await safeFile(base,file),size=(await stat(actual)).size;
  total+=size;if(total>1024*1024*1024||entries.length>=30000)throw Error('Package exceeds 1 GB or 30000 files');entries.push({actual,dest,size});seen.add(dest);
 }
 for(const name of names)await add(root,name,'website/'+name);
 if(comparison){
  const base=path.join(workspace,comparison.id);await add(base,'report.html','reports/comparison/report.html');
  for(const row of comparison.results||[])for(const img of Object.values(row.images||{})){if(!imagePattern.test(img))throw Error('Invalid comparison image path');await add(base,img,'reports/comparison/'+img);}
 }
 const createdAt=new Date().toISOString(),summary={id,createdAt,pages:(clone.pages||[]).length,states:(clone.states||[]).length,files:names.length,warnings:(clone.warnings||[]).length,compareId:comparison?.id||null};
 const dir=path.join(workspace,id),file=path.join(dir,'website.zip');
 const launch=await readFile(new URL('./standalone-server.mjs',import.meta.url),'utf8');
 await mkdir(dir,{recursive:false});
 try{
  const output=createWriteStream(file,{flags:'wx'}),archive=archiver('zip',{zlib:{level:6}});
  const completion=new Promise((resolve,reject)=>{output.once('close',resolve);output.once('error',reject);archive.once('error',reject);archive.on('warning',reject);});
  archive.pipe(output);let done=0;archive.on('entry',()=>onProgress(++done,entries.length+4));
  for(const e of entries)archive.file(e.actual,{name:e.dest});
  const report=body.includeReport===true;
  archive.append(htmlReport(summary,clone,comparison,report),{name:'reports/pack.html'});
  archive.append(JSON.stringify(summary,null,2),{name:'reports/summary.json'});
  archive.append(launch,{name:'serve.mjs'});
  archive.append('Website UI Cloner V1.0\nGiai nen ZIP. Chay node serve.mjs (Node.js 22+) va mo http://127.0.0.1:8080. Hoac dua thu muc website len HTTP hosting rieng sau khi ra soat quyen su dung va du lieu rieng tu.\nWebsite HTML/CSS/JS doc lap, khong co backend. Bao cao: reports/pack.html. Khong chia se neu chua duoc phep.\n',{name:'README.txt'});
  try{await Promise.all([archive.finalize(),completion]);}catch(e){archive.abort();output.destroy();throw e;}
  const manifest={...summary,type:'pack',status:'completed',cloneId:clone.id,file:'website.zip',bytes:(await stat(file)).size,includeReport:report};
  await writeFile(path.join(dir,'manifest.json'),JSON.stringify(manifest,null,2),'utf8');return manifest;
 }catch(e){await rm(dir,{recursive:true,force:true});throw e;}
}
export function createPackJobs(workspace){
 const jobs=new Map();return {
  isBusy:()=>[...jobs.values()].some(j=>j.status==='running'),
  start(body){if(!body||body.confirmed!==true||typeof body.cloneId!=='string'||!idPattern.test(body.cloneId))throw Error('Select clone and confirm authorization');
   if([...jobs.values()].some(j=>j.status==='running'))throw Error('A PACK job is already running');
   const id=randomUUID(),j={id,status:'running',done:0,total:0};jobs.set(id,j);
   void packClone(workspace,body,{id,onProgress:(done,total)=>Object.assign(j,{done,total})}).then(report=>Object.assign(j,{status:'completed',report})).catch(e=>Object.assign(j,{status:'failed',error:String(e.message).slice(0,500)}));return j;},
  async get(id){if(jobs.has(id))return jobs.get(id);try{return {id,status:'completed',report:await getPack(workspace,id)};}catch{return null;}},
  list:id=>listPackages(workspace,id)
 };
}
