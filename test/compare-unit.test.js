import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PNG} from 'pngjs';
import {comparePng} from '../src/compare.js';
const png=(w,h,black=false)=>{const p=new PNG({width:w,height:h});p.data.fill(255);if(black){p.data[0]=p.data[1]=p.data[2]=0;}return PNG.sync.write(p);};
test('identical, changed and missing area metrics',()=>{
 const a=png(4,4);
 assert.equal(comparePng(a,a).similarity,100);
 assert.equal(comparePng(a,png(4,4,true),{threshold:0}).changed,1);
 const r=comparePng(a,png(4,2));
 assert.equal(r.sizeDiff,8);assert.equal(r.similarity,50);assert.equal(r.pixels,16);
 assert.throws(()=>comparePng(a,a,{threshold:2}));
});
