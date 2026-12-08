'use strict';
(()=>{
const el=id=>document.getElementById(id);
let active=null,timer=null,found=[],selected=new Set(),scanProjectId=null,manualTargets=[],running=false;
function project(){return projects.find(p=>p.id===el('scan-project').value);}
function refresh(){
  const select=el('scan-project'),old=select.value;select.replaceChildren(new Option('Chọn dự án',''));
  for(const p of projects)select.add(new Option(p.name,p.id));select.value=old;
  if(select.value!==scanProjectId){found=[];selected.clear();drawPages();}
  buttons();
}
function buttons(){
  const p=project(),allowed=el('scan-permission').checked&&!!p;
  el('scan-project').disabled=running;el('scan-permission').disabled=running;
  el('scan-start').disabled=running||!allowed;
  el('capture-start').disabled=running||!allowed||(!selected.size&&p?.scope==='all'&&p?.mode!=='manual');
  el('job-cancel').disabled=!running;
}
function drawPages(){
  const root=el('scan-list');root.replaceChildren();el('discovered').hidden=!found.length;
  for(const p of found){
    const row=document.createElement('label');row.className='scan-row';
    const check=document.createElement('input');check.type='checkbox';check.disabled=p.status!=='ok'||running;check.checked=selected.has(p.url);
    check.onchange=()=>{if(check.checked)selected.add(p.url);else selected.delete(p.url);buttons();};
    const info=document.createElement('div'),title=document.createElement('b'),small=document.createElement('small');
    title.textContent=p.title||p.url;small.textContent=p.url+' · '+p.source+' · '+p.status+(p.error?' · '+p.error:'');
    info.append(title,small);row.append(check,info);root.append(row);
  }
}
function drawCaptures(rows){
  const root=el('capture-results');root.replaceChildren();
  for(const c of rows){
    const row=document.createElement('div');row.className='scan-row';const info=document.createElement('div'),b=document.createElement('b'),s=document.createElement('small');
    b.textContent=c.width+'px · '+c.status+' · '+c.url;s.textContent=(c.path||c.error||'')+(c.errors?.length?' · '+c.errors.length+' lỗi file':'');info.append(b,s);row.append(info);root.append(row);
  }
}
async function api(route,body){
  const res=await fetch(route,{method:body===undefined?'GET':'POST',headers:{'X-Cloner-Local':'1',...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const data=await res.json();if(!res.ok)throw Error(data.error||'Lỗi API');return data;
}
function message(s){el('job-status').textContent=s;}
function update(j){
  active=j;running=j.status==='running';buttons();
  const p=el('job-progress');if(running&&j.progress.total===null)p.removeAttribute('value');else{p.max=Math.max(1,j.progress.total||j.progress.done);p.value=j.progress.done;}
  const names={running:'Đang chạy',completed:'Hoàn tất',failed:'Lỗi',cancelled:'Đã dừng'};
  message(names[j.status]+' · '+j.progress.done+(j.progress.total!==null?'/'+j.progress.total:'')+(j.message?' · '+j.message:''));
  el('job-folder').textContent='Thư mục: '+j.folder;
  if(j.type==='scan'){
    if(j.pages.length!==found.length){found=j.pages;selected=new Set(found.filter(p=>p.status==='ok').map(p=>p.url));}
    drawPages();buttons();
  }else drawCaptures(j.captures);
  el('manual-panel').hidden=!j.manualReady;
  for(const id of ['manual-nav','manual-resize','manual-shot','manual-finish','manual-login'])el(id).disabled=j.busy||!j.manualReady;
  el('manual-login').checked=j.loginAllowed;
  if(!running){clearTimeout(timer);timer=null;}
}
async function poll(){
  try{update(await api('/api/jobs/'+active.id));if(running)timer=setTimeout(poll,700);}
  catch(e){message(e.message);if(running)timer=setTimeout(poll,2000);}
}
async function start(type){
  if(running||!project()||!el('scan-permission').checked)return;
  const p=project();scanProjectId=p.id;
  let targets=[...selected];
  if(!targets.length)targets=p.scope==='list'?p.urls:[p.url];
  if(type==='capture'&&p.scope==='all'&&p.mode==='auto'&&!selected.size)return;
  if(type==='scan'){found=[];selected.clear();drawPages();}
  else{
    manualTargets=targets;
    el('manual-url').replaceChildren(...targets.map(u=>new Option(u,u)));
    el('manual-width').replaceChildren(...p.viewport.map(w=>new Option(w+'px',w)));
    drawCaptures([]);
  }
  running=true;buttons();message('Đang khởi động Chromium…');
  try{update(await api('/api/'+type,{project:p,targets}));if(running)timer=setTimeout(poll,500);}
  catch(e){running=false;buttons();message(e.message);}
}
async function command(body){if(!active||!running)return;try{update(await api('/api/jobs/'+active.id+'/command',body));}catch(e){message(e.message);}}
el('scan-project').onchange=()=>{scanProjectId=el('scan-project').value;found=[];selected.clear();drawPages();buttons();};
el('scan-permission').onchange=buttons;
el('scan-start').onclick=()=>start('scan');el('capture-start').onclick=()=>start('capture');
el('job-cancel').onclick=()=>command({type:'cancel'});
el('select-all').onclick=()=>{if(running)return;const ok=found.filter(p=>p.status==='ok');selected=selected.size===ok.length?new Set():new Set(ok.map(p=>p.url));drawPages();buttons();};
el('manual-nav').onclick=()=>command({type:'navigate',url:el('manual-url').value});
el('manual-resize').onclick=()=>command({type:'width',width:el('manual-width').value});
el('manual-shot').onclick=()=>command({type:'snapshot',label:el('manual-label').value});
el('manual-finish').onclick=()=>command({type:'finish'});
el('manual-login').onchange=()=>command({type:'login',enabled:el('manual-login').checked});
document.addEventListener('cloner-projects-changed',refresh);refresh();
})();
