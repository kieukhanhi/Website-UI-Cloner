'use strict';
(()=>{
const el=id=>document.getElementById(id),heights={1440:900,1280:800,768:1024,390:844};
let clones=[],preview=null,loading=false,compare=null,busy=false,timer=null,selection=0;
async function api(route,body){
 const r=await fetch(route,{method:body===undefined?'GET':'POST',headers:{'X-Cloner-Local':'1',...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const data=await r.json();if(!r.ok)throw Error(data.error||'Lỗi API');return data;
}
const cloneId=()=>el('preview-clone').value;
function controls(){
 const chosen=!!cloneId();el('preview-start').disabled=loading||!chosen;el('preview-stop').disabled=loading||!preview;
 el('preview-refresh').disabled=loading||busy;el('preview-clone').disabled=loading||busy;
 el('compare-start').disabled=busy||!chosen;el('compare-stop').disabled=!busy;el('compare-history').disabled=busy;
}
function clearReport(){
 el('compare-summary').textContent='';el('compare-results').replaceChildren();el('compare-images').hidden=true;
 el('compare-report').hidden=true;el('compare-report').removeAttribute('href');el('compare-progress').value=0;
}
async function history(selectId){
 const id=cloneId(),stamp=selection,s=el('compare-history');
 s.replaceChildren(new Option('Chọn báo cáo',''));if(!id)return;
 try{const rows=await api('/api/comparisons/'+id);if(stamp!==selection||id!==cloneId())return;
 for(const r of rows)s.add(new Option(r.id.slice(0,8)+' · '+r.status+' · '+(r.summary.mainSimilarity===null?'N/A':r.summary.mainSimilarity.toFixed(2)+'%'),r.id));
 if(selectId)s.value=selectId;}catch(e){el('compare-status').textContent=e.message;}
}
async function refresh(){
 if(loading||busy)return;
 try{const rows=await api('/api/clones'),old=cloneId(),s=el('preview-clone');clones=rows;s.replaceChildren(new Option('Chọn website',''));
 for(const r of rows)s.add(new Option(r.name+' · '+r.pages.length+' trang · '+r.id.slice(0,8),r.id));
 if(rows.some(r=>r.id===old))s.value=old;
 if(!rows.length)el('preview-status').textContent='Chưa có CLONE hoàn tất.';
 if(old!==cloneId()){selection++;clearReport();await stopPreview();}controls();await history();
 }catch(e){el('preview-status').textContent=e.message;}
}
function setFrame(){
 if(!preview)return;
 const file=el('preview-page').value,w=Number(el('preview-width').value);
 const url=new URL(file||'index.html',preview.url).href,frame=el('preview-frame');
 frame.style.width=w+'px';frame.style.height=heights[w]+'px';frame.width=String(w);frame.height=String(heights[w]);if(frame.src!==url)frame.src=url;
 el('preview-open').href=url;
}
async function stopPreview(){
 if(!preview)return;
 loading=true;controls();
 try{await api('/api/preview/stop',{});preview=null;el('preview-frame').removeAttribute('src');el('preview-panel').hidden=true;el('preview-status').textContent='Đã dừng preview';}
 catch(e){el('preview-status').textContent=e.message;}
 finally{loading=false;controls();}
}
el('preview-start').onclick=async()=>{
 if(loading||!cloneId())return;loading=true;controls();
 try{preview=await api('/api/preview',{cloneId:cloneId()});
 const s=el('preview-page');s.replaceChildren();
 for(const p of preview.pages)s.add(new Option(p.url+' · trang chính',p.file));
 for(const p of preview.states)s.add(new Option(p.url+' · '+p.width+'px · '+p.label,p.file));
 el('preview-panel').hidden=false;el('preview-status').textContent='Preview: '+preview.url;setFrame();
 }catch(e){el('preview-status').textContent=e.message;}
 finally{loading=false;controls();}
};
el('preview-stop').onclick=stopPreview;el('preview-page').onchange=()=>{
 const p=[...(preview?.pages||[]),...(preview?.states||[])].find(p=>p.file===el('preview-page').value);
 if(p?.file.startsWith('states/')&&heights[p.width])el('preview-width').value=p.width;setFrame();
};
el('preview-width').onchange=setFrame;
function images(report,r){
 el('compare-images').hidden=false;el('compare-image-title').textContent=r.url+' · '+r.width+'px · '+r.label+' · '+r.similarity.toFixed(2)+'%';
 for(const key of ['original','clone','diff']){const url='/comparison/'+report.id+'/'+r.images[key];el(key+'-image').src=url;el(key+'-link').href=url;}
}
function show(report){
 const s=report.summary,root=el('compare-results');root.replaceChildren();el('compare-images').hidden=true;
 el('compare-summary').textContent='Tương đồng trang chính: '+(s.mainSimilarity===null?'N/A':s.mainSimilarity.toFixed(2)+'%')+' · '+s.passed+' PASS · '+s.failed+' FAIL · '+s.skipped+' SKIP · '+s.errors+' ERROR · '+s.processed+'/'+s.total+' bản capture · '+s.technicalIssues+' bản có lỗi kỹ thuật';
 el('compare-report').href='/comparison/'+report.id+'/report.html';el('compare-report').hidden=false;
 for(const r of report.results){
  const row=document.createElement('div');row.className='scan-row compare-row';const info=document.createElement('div'),title=document.createElement('b'),sub=document.createElement('small');
  title.className=r.status==='pass'?'compare-pass':r.status==='fail'?'compare-fail':'';
  title.textContent=r.status.toUpperCase()+' · '+(r.similarity===undefined?'—':r.similarity.toFixed(2)+'%')+' · '+r.width+'px · '+r.label+' · '+r.kind;
  sub.textContent=r.url+' · '+(r.error||r.file||'')+(r.changed!==undefined?' · '+r.changed+' pixel khác · '+r.sizeDiff+' pixel do kích thước':'');
  info.append(title,sub);row.append(info);
  if(r.images){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='Xem ảnh';b.onclick=()=>images(report,r);row.append(b);}
  root.append(row);
 }
 const first=report.results.find(r=>r.images);if(first)images(report,first);
}
function update(j){
 compare=j;busy=j.status==='running';controls();
 const p=el('compare-progress');if(busy&&!j.total)p.removeAttribute('value');else{p.max=Math.max(1,j.total||1);p.value=j.done||0;}
 el('compare-status').textContent=({running:'Đang so sánh',completed:'Đã hoàn tất',cancelled:'Đã dừng',failed:'Lỗi'})[j.status]+' · '+(j.done||0)+'/'+(j.total||'?')+(j.error?' · '+j.error:'');
 if(j.report)show(j.report);
 if(busy)timer=setTimeout(()=>poll(j.id),700);else{clearTimeout(timer);if(j.report)void history(j.id);}
}
async function poll(id){try{update(await api('/api/compare/'+id));}catch(e){el('compare-status').textContent=e.message;timer=setTimeout(()=>poll(id),2000);}}
el('compare-start').onclick=async()=>{
 if(busy||!cloneId())return;
 const target=el('compare-target'),threshold=el('compare-threshold');
 if(!target.value||!threshold.value||!target.reportValidity()||!threshold.reportValidity())return;
 busy=true;controls();clearReport();el('compare-status').textContent='Đang chuẩn bị…';
 try{update(await api('/api/compare',{cloneId:cloneId(),target:Number(target.value),threshold:Number(threshold.value)}));}
 catch(e){busy=false;controls();el('compare-status').textContent=e.message;}
};
el('compare-stop').onclick=async()=>{if(!busy||!compare)return;try{await api('/api/compare/'+compare.id+'/cancel',{});el('compare-status').textContent='Đang dừng sau trang hiện tại…';}catch(e){el('compare-status').textContent=e.message;}};
el('compare-history').onchange=async()=>{const id=el('compare-history').value;if(!id)return;try{const j=await api('/api/compare/'+id);if(j.report){show(j.report);el('compare-status').textContent='Đang xem báo cáo đã lưu';}}catch(e){el('compare-status').textContent=e.message;}};
el('preview-clone').onchange=async()=>{selection++;clearReport();await stopPreview();controls();await history();};
el('preview-refresh').onclick=refresh;document.addEventListener('cloner-clone-completed',refresh);refresh();
})();
