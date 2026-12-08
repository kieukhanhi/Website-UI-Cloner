import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,stat} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {cleanupPlan,trashWorkspace} from '../src/workspace-cleanup.js';
test('cleanup includes dependencies, requires exact confirmation and preserves unrelated data',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'cleanup-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const capture=randomUUID(),clone=randomUUID(),compare=randomUUID(),pack=randomUUID(),other=randomUUID();
 for(const m of [{id:capture,type:'capture'},{id:clone,type:'clone',captureId:capture},{id:compare,type:'compare',cloneId:clone},{id:pack,type:'pack',cloneId:clone,compareId:compare},{id:other,type:'scan'}]){
  await mkdir(path.join(root,m.id));await writeFile(path.join(root,m.id,m.type==='compare'?'report.json':'manifest.json'),JSON.stringify({...m,status:'completed'}));
 }
 const plan=await cleanupPlan(root,[capture]);assert.equal(plan.length,4);
 await assert.rejects(trashWorkspace(root,[capture],[capture]));
 await assert.rejects(cleanupPlan(root,['../']));
 const r=await trashWorkspace(root,[capture],plan.map(x=>x.id));assert.equal(r.removed.length,4);
 await assert.rejects(stat(path.join(root,capture)));assert.ok((await stat(path.join(r.trash,capture))).isDirectory());assert.ok((await stat(path.join(root,other))).isDirectory());
});
