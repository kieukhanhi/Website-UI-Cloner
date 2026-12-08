'use strict';
(()=>{
 const el=id=>document.getElementById(id);
 let busy=false,plan=null,revision=0;
 const status=s=>el('export-status').textContent=s;
 const slug=()=>el('export-slug').value.trim(),clone=()=>el('export-clone').value;
 const valid=()=>!!clone()&&/^[a-z0-9][a-z0-9-]{0,59}$/.test(slug());
 async function api(route,body){
  const r=await fetch(route,{method:body===undefined?'GET':'POST',headers:{'X-Cloner-Local':'1',...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const d=await r.json();if(!r.ok)throw Error(d.error||'Lỗi API');return d;
 }
 function controls(){
  for(const id of ['export-clone','export-slug','export-refresh'])el(id).disabled=busy;
  el('export-plan').disabled=busy||!valid();
  for(const id of ['export-confirm','export-public'])el(id).disabled=busy||!plan;
  el('export-start').disabled=busy||!plan||!el('export-confirm').checked||!el('export-public').checked;
 }
 function reset(){revision++;plan=null;el('export-confirm').checked=false;el('export-public').checked=false;el('export-path').textContent='customers/'+(slug()||'...')+'/';el('export-plan-result').textContent='';controls();}
 function show(r){
  el('export-result').hidden=false;el('export-link').href=r.url;el('export-link').textContent=r.folder+' · '+r.sha.slice(0,8);el('export-prompt').value=r.prompt;
 }
 async function history(){
  const rows=await api('/api/exports'),root=el('export-history');root.replaceChildren();
  for(const j of rows){const r=j.report,line=document.createElement('div'),b=document.createElement('button'),text=document.createElement('div');line.className='scan-row compare-row';text.textContent=r.folder+' · '+r.sha.slice(0,8);b.type='button';b.className='secondary';b.textContent='Xem Prompt';b.onclick=()=>show(r);line.append(text,b);root.append(line);}
 }
 async function refresh(){
  if(busy)return;
  try{const old=clone(),rows=await api('/api/clones'),s=el('export-clone');s.replaceChildren(new Option('Chọn website',''));for(const c of rows)s.add(new Option(c.name+' · '+c.pages.length+' trang · '+c.id.slice(0,8),c.id));if(rows.some(c=>c.id===old))s.value=old;reset();await history();}catch(e){status(e.message);}
 }
 el('export-clone').onchange=reset;el('export-slug').oninput=reset;el('export-refresh').onclick=refresh;el('export-confirm').onchange=controls;el('export-public').onchange=controls;
 el('export-plan').onclick=async()=>{
  if(busy||!valid())return;const token=++revision;plan=null;controls();
  try{const p=await api('/api/export/plan',{cloneId:clone(),slug:slug()});if(token!==revision)return;plan=p;el('export-plan-result').textContent=p.fileCount+' file · '+(p.bytes/1048576).toFixed(2)+' MB · '+p.folder;controls();}catch(e){if(token===revision)status(e.message);}
 };
 async function poll(id){
  try{const j=await api('/api/export/'+id);
   if(j.status==='running'){status(({prepare:'Chuẩn bị',fetch:'Tải main',copy:'Sao chép file',commit:'Tạo commit',push:'Push GitHub'})[j.stage]||j.stage);setTimeout(()=>poll(id),700);return;}
   busy=false;el('export-progress').value=j.status==='completed'?1:0;reset();
   if(j.status==='completed'){status('Đã push thành công');show(j.report);await history();}else status('Lỗi: '+j.error);
  }catch(e){status(e.message);setTimeout(()=>poll(id),2000);}
 }
 el('export-start').onclick=async()=>{
  if(busy||!plan||!el('export-confirm').checked||!el('export-public').checked)return;
  if(!confirm('Commit và push '+plan.fileCount+' file vào '+plan.folder+' trên Website-UI-Cloner/main? Dữ liệu có thể công khai.'))return;
  busy=true;controls();el('export-progress').removeAttribute('value');status('Đang chuẩn bị…');
  try{const j=await api('/api/export',{cloneId:clone(),slug:slug(),confirmed:true,publicConfirmed:true});await poll(j.id);}catch(e){busy=false;el('export-progress').value=0;controls();status(e.message);}
 };
 el('export-copy').onclick=async()=>{const field=el('export-prompt');try{await navigator.clipboard.writeText(field.value);status('Đã sao chép Prompt');}catch{field.focus();field.select();status('Nhấn Ctrl+C để sao chép');}};
 document.addEventListener('cloner-clone-completed',refresh);controls();refresh();
})();
