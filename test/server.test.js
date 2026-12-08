import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from '../src/server.js';
test('dashboard, static files, health and unsupported routes', async t=>{
 const server=createServer();
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 const home=await fetch(base); assert.equal(home.status,200); assert.match(await home.text(),/Website UI Cloner/);
 assert.equal((await fetch(base+'/app.js')).status,200);
 assert.equal((await fetch(base+'/app.css')).status,200);
 assert.deepEqual(await (await fetch(base+'/health')).json(),{ok:true,step:3});
 assert.equal((await fetch(base+'/package.json')).status,404);
 assert.equal((await fetch(base+'/api/scan',{method:'POST'})).status,403);
 assert.equal((await fetch(base+'/health',{method:'POST'})).status,405);
});
