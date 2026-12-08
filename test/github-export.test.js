import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import {exportClone,exportPlan,customerSlug,makePrompt} from '../src/github-export.js';
const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8',windowsHide:true}).trim();
test('export copies only website files, preserves binary bytes, and refuses overwrites',{timeout:60000},async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'export-test-'));t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
 const workspace=path.join(root,'workspace'),id=randomUUID(),dir=path.join(workspace,id),site=path.join(dir,'website'),image='assets/media/'+'a'.repeat(64)+'.png';
 await mkdir(path.join(site,'assets','media'),{recursive:true});
 const binary=Buffer.from([137,80,78,71,0,255,128,10]);
 await writeFile(path.join(site,'index.html'),'<html><body>Demo</body></html>');
 await writeFile(path.join(site,image),binary);
 await writeFile(path.join(site,'.env'),'never export');
 await writeFile(path.join(site,'clone-report.json'),'private report');
 await writeFile(path.join(dir,'manifest.json'),JSON.stringify({type:'clone',status:'completed',id,pages:[{file:'index.html'}],states:[]}));
 const remote=path.join(root,'remote.git'),seed=path.join(root,'seed');
 await mkdir(remote);await mkdir(seed);
 git(remote,'init','--bare','--initial-branch=main');git(seed,'init','--initial-branch=main');
 await writeFile(path.join(seed,'README.md'),'seed');
 git(seed,'add','.');git(seed,'-c','user.name=CI','-c','user.email=ci@example.test','commit','-m','seed');
 git(seed,'push',remote,'main');
 // Isolated author identity for export subprocess, no global config changes.
 const previous={};for(const [k,v] of Object.entries({GIT_AUTHOR_NAME:'CI',GIT_AUTHOR_EMAIL:'ci@example.test',GIT_COMMITTER_NAME:'CI',GIT_COMMITTER_EMAIL:'ci@example.test'})){previous[k]=process.env[k];process.env[k]=v;}
 try{
  const plan=await exportPlan(workspace,id,'customer-001');assert.equal(plan.files.length,2);
  await assert.rejects(exportClone(workspace,{cloneId:id,slug:'customer-001',confirmed:true},{remoteUrl:remote}));
  const result=await exportClone(workspace,{cloneId:id,slug:'customer-001',confirmed:true,publicConfirmed:true},{remoteUrl:remote});
  assert.match(result.sha,/^[a-f0-9]{40}$/);assert.match(result.prompt,/AI-Website-Design-Studio/);assert.ok(result.prompt.includes(result.sha));
  const listing=git(remote,'ls-tree','-r','--name-only','main');assert.ok(listing.includes('customers/customer-001/index.html'));assert.ok(!listing.includes('.env'));assert.ok(!listing.includes('clone-report.json'));
  const raw=execFileSync('git',['show','main:customers/customer-001/'+image],{cwd:remote});assert.deepEqual(raw,binary);
  assert.equal(git(remote,'show','main:README.md'),'seed');
  await assert.rejects(exportClone(workspace,{cloneId:id,slug:'customer-001',confirmed:true,publicConfirmed:true},{remoteUrl:remote}),/đã tồn tại/);
  assert.equal(git(remote,'rev-parse','main'),result.sha);
 }finally{for(const [k,v] of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
test('slug and prompt cannot escape customer directory',()=>{
 for(const s of ['../x','a/b','-x','UPPER','con','a;git'])assert.throws(()=>customerSlug(s));
 assert.throws(()=>makePrompt('ok','main'));assert.ok(makePrompt('ok','a'.repeat(40)).includes('customers/ok/demo-v1/'));
});
