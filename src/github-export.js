import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,mkdir,readdir,lstat,realpath,copyFile,rm,readFile,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {getManifest,safeFile,pagePattern,idPattern} from './preview.js';

const exec=promisify(execFile);
export const repository='kieukhanhi/Website-UI-Cloner';
export const destination='kieukhanhi/AI-Website-Design-Studio';
const remote='https://github.com/'+repository+'.git';
const asset=/^assets\/(?:css\/[a-f0-9]+\.css|js\/ui\.js|media\/[a-f0-9]+\.[a-z0-9]+)$/i;
const dirs=new Set(['pages','states','assets','assets/css','assets/js','assets/media']);
export function customerSlug(s){
 if(typeof s!=='string'||! /^[a-z0-9][a-z0-9-]{0,59}$/.test(s)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(s))throw Error('Mã khách hàng: 1–60 ký tự a-z, 0-9, dấu gạch ngang.');
 return s;
}
export function makePrompt(slug,sha){
 slug=customerSlug(slug);
 if(!/^[a-f0-9]{40}$/.test(sha))throw Error('Invalid commit SHA');
 return 'Hãy đọc toàn bộ website tại repository '+repository+', ref '+sha+', thư mục customers/'+slug+'/ (chỉ đọc). Thiết kế lại giao diện hiện đại, chuyên nghiệp để trình bày khách hàng; giữ thương hiệu, nội dung, tài nguyên được phép và các tương tác cần thiết. Chỉ dùng HTML/CSS/JavaScript thuần; responsive desktop, tablet, mobile. Sao chép đầy đủ tài nguyên nhị phân sang local trong demo, không hotlink hoặc phụ thuộc repo nguồn. Lưu vào '+destination+'/main, thư mục customers/'+slug+'/demo-v1/. Không ghi đè bản demo tồn tại, không sửa repo nguồn hoặc khách hàng khác; kiểm tra quyền ghi, liên kết, ảnh, slider và responsive trước khi commit. Báo kết quả kiểm thử thật, commit SHA và các giới hạn.';
}
async function collect(root,sub=''){
 const out=[];
 for(const d of await readdir(path.join(root,sub),{withFileTypes:true})){
  const name=sub?sub+'/'+d.name:d.name;
  if(d.isSymbolicLink())continue;
  if(d.isDirectory()&&dirs.has(name))out.push(...await collect(root,name));
  else if(d.isFile()&&(pagePattern.test(name)||asset.test(name)))out.push(name);
 }
 return out.sort();
}
export async function exportPlan(workspace,cloneId,slug){
 slug=customerSlug(slug);
 const m=await getManifest(workspace,cloneId,'clone');
 const root=path.join(workspace,cloneId,'website'),base=await realpath(workspace);
 if(await realpath(root)!==path.join(base,cloneId,'website'))throw Error('Invalid clone directory');
 const files=await collect(root);
 if(!files.includes('index.html'))throw Error('Missing index.html');
 for(const p of [...(m.pages||[]),...(m.states||[])])if(!files.includes(p.file))throw Error('Missing clone page: '+p.file);
 let bytes=0;
 for(const name of files){
  const file=await safeFile(root,name),s=await lstat(file);
  if(s.size>90_000_000)throw Error('File exceeds 90 MB: '+name);
  bytes+=s.size;
 }
 if(bytes>300_000_000||files.length>10000)throw Error('Export limit: 300 MB / 10000 files');
 return {cloneId,slug,root,files,bytes,repository,branch:'main',folder:'customers/'+slug+'/'};
}
function gitEnv(){
 const env={...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never',GIT_LFS_SKIP_SMUDGE:'1'};
 // Do not inherit repository/index overrides from a terminal session.
 for(const k of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES','GIT_CONFIG_COUNT','GIT_CONFIG_PARAMETERS','GIT_NAMESPACE'])delete env[k];
 return env;
}
async function git(args,cwd,hooks){
 try{
  const {stdout}=await exec('git',['-c','core.hooksPath='+hooks,'-c','commit.gpgsign=false',...args],{cwd,env:gitEnv(),timeout:180000,maxBuffer:8*1024*1024,windowsHide:true});
  return stdout.trim();
 }catch(e){
  if(e.code==='ENOENT')throw Error('Git chưa được cài đặt hoặc chưa có trong PATH.');
  const msg=String(e.stderr||'');
  if(/authentication|credential|403|permission denied|could not read username|access denied/i.test(msg))throw Error('GitHub từ chối xác thực. Đăng nhập Git Credential Manager trong Terminal rồi thử lại.');
  if(/non-fast-forward|fetch first|rejected/i.test(msg))throw Error('main đã thay đổi hoặc push bị từ chối. Không force push; thử lại sau khi kiểm tra quyền.');
  if(/tell me who you are|author identity unknown/i.test(msg))throw Error('Cần cấu hình git user.name và user.email trước khi export.');
  throw Error('Git thất bại tại bước '+args[0]+'. Kiểm tra Git, kết nối và quyền repository.');
 }
}
export async function exportClone(workspace,body,{remoteUrl=remote,onStage=()=>{}}={}){
 if(body?.confirmed!==true||body?.publicConfirmed!==true)throw Error('Cần xác nhận quyền công khai dữ liệu và rà soát mã nguồn.');
 const plan=await exportPlan(workspace,body.cloneId,body.slug);
 const temp=await mkdtemp(path.join(os.tmpdir(),'ui-export-')),checkout=path.join(temp,'repo'),hooks=path.join(temp,'hooks');
 await mkdir(hooks);
 try{
  onStage('fetch');
  // A temporary isolated checkout: never stage the user's working tree.
  await git(['clone','--depth','1','--single-branch','--branch','main','--no-tags','--',remoteUrl,checkout],temp,hooks);
  const base=await realpath(checkout),customers=path.join(base,'customers');
  await mkdir(customers,{recursive:true});
  if((await lstat(customers)).isSymbolicLink()||await realpath(customers)!==customers)throw Error('Invalid customers folder');
  const names=await readdir(customers);
  if(names.some(n=>n.toLowerCase()===plan.slug))throw Error('Thư mục khách hàng đã tồn tại. Không ghi đè; chọn mã mới.');
  const target=path.join(customers,plan.slug);
  await mkdir(target);
  onStage('copy');
  for(const name of plan.files){
   const from=await safeFile(plan.root,name),to=path.join(target,name);
   await mkdir(path.dirname(to),{recursive:true});await copyFile(from,to);
  }
  const relative='customers/'+plan.slug;
  // Force-add only the reviewed allowlisted folder, even if local ignore rules match an asset.
  await git(['add','-f','--',relative],checkout,hooks);
  const staged=(await git(['diff','--cached','--name-only'],checkout,hooks)).split(/\r?\n/).filter(Boolean);
  if(staged.length!==plan.files.length||staged.some(n=>!n.startsWith(relative+'/')))throw Error('Unexpected staged files');
  onStage('commit');
  await git(['commit','-m','export(customer): '+plan.slug],checkout,hooks);
  const sha=await git(['rev-parse','HEAD'],checkout,hooks);
  onStage('push');
  await git(['push','--',remoteUrl,'HEAD:refs/heads/main'],checkout,hooks);
  return {slug:plan.slug,repository,branch:'main',folder:plan.folder,sha,files:plan.files.length,bytes:plan.bytes,url:'https://github.com/'+repository+'/tree/'+sha+'/'+relative,prompt:makePrompt(plan.slug,sha)};
 }finally{await rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:100});}
}
export function createExportJobs(workspace){
 const jobs=new Map();
 return {
  isBusy:()=>[...jobs.values()].some(j=>j.status==='running'),
  async plan(body){const {root,files,...p}=await exportPlan(workspace,body.cloneId,body.slug);return {...p,fileCount:files.length};},
  start(body){
   if(body?.confirmed!==true||body?.publicConfirmed!==true||!idPattern.test(String(body.cloneId)))throw Error('Select clone and confirm export');
   customerSlug(body.slug);
   if([...jobs.values()].some(j=>j.status==='running'))throw Error('An EXPORT job is already running');
   const id=randomUUID(),job={id,status:'running',stage:'prepare'};jobs.set(id,job);
   void exportClone(workspace,body,{onStage:stage=>job.stage=stage}).then(async report=>{
    job.report=report;
    // Keep only the resulting public commit reference, not credentials or source.
    try{const dir=path.join(workspace,'.exports');await mkdir(dir,{recursive:true});await writeFile(path.join(dir,id+'.json'),JSON.stringify({id,status:'completed',stage:'done',report},null,2));}catch{}
    job.status='completed';job.stage='done';
   }).catch(e=>Object.assign(job,{status:'failed',error:String(e.message).slice(0,500)}));
   return job;
  },
  async get(id){if(!idPattern.test(id))return null;if(jobs.has(id))return jobs.get(id);try{const j=JSON.parse(await readFile(await safeFile(workspace,'.exports/'+id+'.json'),'utf8'));return j.id===id?j:null;}catch{return null;}},
  async list(){const dir=path.join(workspace,'.exports'),out=[];for(const d of await readdir(dir,{withFileTypes:true}).catch(()=>[])){if(!d.isFile()||!idPattern.test(d.name.slice(0,-5))||!d.name.endsWith('.json'))continue;try{const j=JSON.parse(await readFile(await safeFile(workspace,'.exports/'+d.name),'utf8'));if(j.status==='completed'&&j.report?.repository===repository)out.push(j);}catch{}}return out;}
 };
}
