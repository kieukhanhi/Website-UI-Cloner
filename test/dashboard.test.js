import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from '../src/server.js';
test('save, persist, edit, delete and mobile dashboard', async t=>{
 const server=createServer();
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const browser=await chromium.launch();
 try {
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.locator('#name').fill('Test project');
 await page.locator('#url').fill('https://example.com');
 await page.locator('#scope').selectOption('list');
 await page.locator('#urls').fill('https://example.com/about');
 await page.locator('#save').click();
 assert.equal(await page.locator('#project-count').textContent(),'1');
 await page.reload();
 assert.equal(await page.locator('#project-count').textContent(),'1');
 await page.getByRole('button',{name:'Chỉnh sửa'}).click();
 assert.equal(await page.locator('#urls').inputValue(),'https://example.com/about');
 await page.locator('#name').fill('Updated project');
 await page.locator('#save').click();
 assert.match(await page.locator('#project-list').textContent(),/Updated project/);
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Xóa',exact:true}).click();
 assert.equal(await page.locator('#project-count').textContent(),'0');
 } finally {await browser.close();}
});
