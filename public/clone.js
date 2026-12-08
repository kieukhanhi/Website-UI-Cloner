'use strict';
(()=>{
const el=id=>document.getElementById(id);
let busy=false,timer=null;
async function api(url,body){
 const r=await fetch(url,{method:body===undefined?'GET':'POST',headers:{'X-Cloner-Local':'1',...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const data=await r.json();if(!r.ok)throw Error(data.error||'Lỗi API');return data;
}
function status(s){el('clone-status').textContent=s;}
function controls(){el('clone-start').disabled=busy||!el('clone-capture').value;el('clone-refresh').disabled=busy;el('clone-capture').disabled=busy;}
async function refresh(){
 if(busy)return;
 try{const rows=await api('/api/captures'),select=el('clone-capture'),old=select.value;
 select.replaceChildren(new Option('Chọn bộ dữ liệu',''));
 for(const r of rows)select.add(new Option(r.name+' · '+r.url+' · '+r.count+' bản capture · '+r.id.slice(0,8),r.id));
 if(rows.some(r=>r.id===old))select.value=old;
 if(!rows.length)status('Chưa có CAPTURE hoàn tất.');controls();
 }catch(e){status(e.message);}
}
function row(title,detail){
 const div=document.createElement('div');div.className='scan-row';const info=document.createElement('div'),b=document.createElement('b'),s=document.createElement('small');b.textContent=title;s.textContent=detail;info.append(b,s);div.append(info);return div;
}
function show(report){
 el('clone-folder').textContent='Mã nguồn: '+report.folder;
 const root=el('clone-results');root.replaceChildren();
 const summary=document.createElement('p');summary.className='clone-summary';summary.textContent=report.pages.length+' trang · '+report.states.length+' bản trạng thái/viewport · '+report.assets+' tài nguyên · '+report.warnings.length+' cảnh báo';root.append(summary);
 for(const p of report.pages)root.append(row(p.file,p.url+' · '+p.width+'px'));
 for(const w of report.warnings.slice(0,50))root.append(row(w.type,w.detail));
 if(report.warnings.length>50)root.append(row('Xem toàn bộ cảnh báo','clone-report.json'));
}
function update(j){
 busy=j.status==='running';controls();
 const progress=el('clone-progress');if(busy&&!j.total)progress.removeAttribute('value');else{progress.max=Math.max(1,j.total);progress.value=j.done;}
 if(j.status==='completed'){status('Hoàn tất sinh mã nguồn');show(j.report);document.dispatchEvent(new Event('cloner-clone-completed'));}
 else if(j.status==='failed')status('Lỗi: '+j.error);
 else{status('Đang tái tạo '+j.done+'/'+(j.total||'?'));timer=setTimeout(()=>poll(j.id),600);}
}
async function poll(id){try{update(await api('/api/clone/'+id));}catch(e){status(e.message);timer=setTimeout(()=>poll(id),2000);}}
el('clone-refresh').onclick=refresh;
el('clone-capture').onchange=controls;
el('clone-start').onclick=async()=>{
 if(busy||!el('clone-capture').value)return;
 busy=true;controls();status('Đang chuẩn bị CLONE…');el('clone-results').replaceChildren();el('clone-folder').textContent='';
 try{update(await api('/api/clone',{captureId:el('clone-capture').value}));}catch(e){busy=false;controls();status(e.message);}
};
window.addEventListener('focus',refresh);refresh();
})();
