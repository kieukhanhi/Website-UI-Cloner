import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline/promises';
import {packClone} from './pack.js';
import {listClones} from './preview.js';
const workspace=fileURLToPath(new URL('../workspace/',import.meta.url));
const rl=createInterface({input:process.stdin,output:process.stdout});
try{
 const clones=await listClones(workspace);if(!clones.length)throw Error('No completed CLONE. Run START.bat first.');
 for(const c of clones)console.log(c.id+'  '+c.name+'  '+c.pages.length+' page(s)');
 const cloneId=process.argv[2]||await rl.question('Clone ID: '),compareId=process.argv[3]||'';
 const confirm=await rl.question('Authorized to export and reviewed sensitive content? Type YES: ');
 if(confirm!=='YES')throw Error('Cancelled');
 const result=await packClone(workspace,{cloneId,compareId,includeReport:!!compareId,confirmed:true});
 console.log('ZIP: '+workspace+result.id+'/website.zip');
}catch(e){console.error(e.message);process.exitCode=1;}finally{rl.close();}
