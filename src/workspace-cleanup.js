import {readdir,readFile,mkdir,rename,realpath,lstat} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {idPattern,safeFile} from './preview.js';
export async function cleanupPlan(workspace,ids){
 if(!Array.isArray(ids)||!ids.length||ids.length>10000||ids.some(id=>typeof id!=='string'||!idPattern.test(id)))throw Error('ID dữ liệu không hợp lệ');
 const records=new Map();
 for(const d of await readdir(workspace,{withFileTypes:true})){
  if(!d.isDirectory()||!idPattern.test(d.name))continue;
  for(const file of ['manifest.json','report.json'])try{
   const m=JSON.parse(await readFile(await safeFile(workspace,d.name+'/'+file),'utf8'));
   if(m.id===d.name&&['scan','capture','clone','compare','pack'].includes(m.type)&&['completed','cancelled','failed'].includes(m.status)){
    records.set(d.name,{id:d.name,type:m.type,dependencies:[m.captureId,m.cloneId,m.compareId].filter(x=>typeof x==='string'&&idPattern.test(x))});break;
   }
  }catch{}
 }
 const chosen=new Set(ids);
 for(const id of chosen)if(!records.has(id))throw Error('Không tìm thấy dữ liệu đã kết thúc: '+id);
 let changed=true;while(changed){changed=false;for(const r of records.values())if(!chosen.has(r.id)&&r.dependencies.some(id=>chosen.has(id))){chosen.add(r.id);changed=true;}}
 return [...chosen].sort().map(id=>({id,type:records.get(id).type}));
}
export async function trashWorkspace(workspace,ids,confirmedIds){
 const plan=await cleanupPlan(workspace,ids);
 if(!Array.isArray(confirmedIds)||JSON.stringify([...new Set(confirmedIds)].sort())!==JSON.stringify(plan.map(r=>r.id)))throw Error('Danh sách phụ thuộc đã thay đổi. Hãy kiểm tra lại trước khi xóa.');
 const base=await realpath(workspace),trash=path.join(base,'.trash');
 await mkdir(trash,{recursive:true});
 if((await lstat(trash)).isSymbolicLink()||await realpath(trash)!==trash)throw Error('Thư mục thùng rác không hợp lệ');
 const dest=path.join(trash,randomUUID());await mkdir(dest);
 const moved=[];
 try{
  for(const {id} of plan){
   const source=path.join(base,id);
   if((await lstat(source)).isSymbolicLink()||await realpath(source)!==source)throw Error('Thư mục dữ liệu không hợp lệ');
   await rename(source,path.join(dest,id));moved.push(id);
  }
 }catch(e){for(const id of moved.reverse())await rename(path.join(dest,id),path.join(base,id));throw e;}
 return {removed:plan,trash:dest};
}
