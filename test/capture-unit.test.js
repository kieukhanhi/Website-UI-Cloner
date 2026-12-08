import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanUrl,validateConfig} from '../src/capture.js';
const config={url:'https://example.com/',scope:'all',mode:'auto',limit:5,depth:2,viewport:['390'],capture:['dom']};
test('validate scoped URLs and limits',()=>{
 assert.equal(cleanUrl('/about#x',config.url),'https://example.com/about');
 assert.throws(()=>cleanUrl('javascript:void(0)'));
 assert.throws(()=>cleanUrl('https://example.com/logout'));
 assert.throws(()=>cleanUrl('https://example.com/?token=abc'));
 assert.equal(validateConfig(config).origin,'https://example.com');
 assert.throws(()=>validateConfig({...config,scope:'list',urls:['https://elsewhere.com/']}));
 assert.throws(()=>validateConfig({...config,limit:501}));
});
