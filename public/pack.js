'use strict';
(()=>{
const el=id=>document.getElementById(id);let busy=false,rows=[],generation=0;
const bytes=n=>Number(n)>=1048576?(n/1048576).toFixed(2)+' MB':(Number(n)/1024).toFixed(1)+' KB';
async function api(route,body){const r=await fetch(route,{method:body===undefined?'GET':'POST',headers:{'X-Cloner-Local':'1',...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});const data=await r.json();if(!r.ok)throw Error(data.error||'Lỗi API');return data;}
const id=()=>el('pack-clone').value;
const status=s=>el('pack-status').textContent=s;
function controls(){for(const k of ['pack-clone','pack-detail','pack-confirm','pack-refresh'])el(k).disabled=busy;el('pack-compare').disabled=busy||!el('pack-detail').checked||!id();el('pack-start').disabled=busy||!id()||!el('pack-confirm').checked;}
function link(p){const a=document.createElement('a');a.className='pack-download';a.href='/package/'+p.id+'/website.zip';a.textContent='Tải ZIP · '+bytes(p.bytes);return a;}
async function history(){
 const clone=id(),g=++generation;el('pack-history').replaceChildren();const select=el('pack-compare');select.replaceChildren(new Option('Không kèm',''));
 if(!clone)return;
 try{const [packages,reports]=await Promise.all([api('/api/packages/'+clone),api('/api/comparisons/'+clone)]);if(g!==generation||id()!==clone)return;
 for(const r of reports.filter(r=>r.status==='completed'))select.add(new Option(r.id.slice(0,8)+' · '+(r.summary.mainSimilarity==null?'N/A':r.summary.mainSimilarity.toFixed(2)+'%'),r.id));
 for(const p of packages){const row=document.createElement('div');row.className='scan-row compare-row';const text=document.createElement('div');text.textContent=p.createdAt+' · '+p.pages+' trang · '+(p.compareId?'Có COMPARE':'Không COMPARE');row.append(text,link(p),deleteButton([p.id]));el('pack-history').append(row);}
 }catch(e){status(e.message);}controls();
}
async function refresh(){
 if(busy)return;try{const old=id(),clones=await api('/api/clones'),s=el('pack-clone');s.replaceChildren(new Option('Chọn website',''));for(const c of clones)s.add(new Option(c.name+' · '+c.pages.length+' trang · '+c.id.slice(0,8),c.id));if(clones.some(c=>c.id===old))s.value=old;else el('pack-confirm').checked=false;controls();await history();}catch(e){status(e.message);}
}
async function poll(job){
 try{
 const j=await api('/api/pack/'+job),p=el('pack-progress');
 if(j.total){p.max=j.total;p.value=j.done||0;}else if(j.status==='running')p.removeAttribute('value');
 if(j.status==='running'){status('Đang đóng gói '+j.done+'/'+(j.total||'?'));setTimeout(()=>poll(job),600);return;}
 busy=false;el('pack-confirm').checked=false;controls();
 if(j.status==='completed'){status('Đã tạo ZIP '+bytes(j.report.bytes));await history();await catalog();}else status('Lỗi: '+j.error);
 }catch(e){status(e.message);setTimeout(()=>poll(job),2000);}
}
el('pack-start').onclick=async()=>{if(busy||!id()||!el('pack-confirm').checked)return;busy=true;controls();status('Đang chuẩn bị PACK…');try{const j=await api('/api/pack',{cloneId:id(),includeReport:el('pack-detail').checked,compareId:el('pack-detail').checked?el('pack-compare').value:'',confirmed:true});await poll(j.id);}catch(e){busy=false;controls();status(e.message);}};
el('pack-clone').onchange=()=>{el('pack-confirm').checked=false;controls();void history();};
el('pack-confirm').onchange=controls;
el('pack-detail').onchange=()=>{el('pack-confirm').checked=false;if(!el('pack-detail').checked)el('pack-compare').value='';controls();};
el('pack-compare').onchange=()=>{el('pack-confirm').checked=false;controls();};
el('pack-refresh').onclick=refresh;
function deleteButton(ids,label='Xóa'){
 const b=document.createElement('button');b.type='button';b.className='danger';b.textContent=label;
 b.onclick=async()=>{
  if(busy)return;
  b.disabled=true;
  try{
   const plan=await api('/api/workspace/cleanup-plan',{ids});
   const counts={};for(const r of plan)counts[r.type]=(counts[r.type]||0)+1;
   const description=Object.entries(counts).map(([type,n])=>n+' '+type.toUpperCase()).join(', ');
   if(!confirm('Chuyển '+plan.length+' bộ dữ liệu vào thùng rác? '+description+'. Bao gồm các kết quả phụ thuộc. Không xóa ZIP đã tải về.'))return;
   const result=await api('/api/workspace/trash',{ids,confirmedIds:plan.map(r=>r.id)});
   alert('Đã chuyển '+result.removed.length+' bộ dữ liệu vào thùng rác local. Có thể khôi phục từ '+result.trash);
   location.reload();
  }catch(e){alert(e.message);}finally{b.disabled=false;}
 };return b;
}
function drawCatalog(){
 const root=el('catalog-results'),q=el('catalog-search').value.toLowerCase();root.replaceChildren();
 for(const group of rows.filter(g=>(g.name+' '+g.url).toLowerCase().includes(q))){
  const box=document.createElement('details');box.className='catalog-card';const title=document.createElement('summary');title.textContent=group.name+' · '+group.url;box.append(title);
  const meta=document.createElement('p');meta.textContent=group.scans.length+' SCAN · '+group.captures.length+' CAPTURE · '+group.clones.length+' CLONE';box.append(meta);const all=[...group.scans,...group.captures,...group.clones].map(x=>x.id);if(all.length){const del=deleteButton(all,'Xóa toàn bộ dữ liệu dự án');del.classList.add('catalog-delete');box.append(del);}
  for(const run of [...group.scans.map(s=>({...s,type:'SCAN'})),...group.captures.map(s=>({...s,type:'CAPTURE'}))]){const p=document.createElement('p');p.textContent=run.type+' · '+run.id.slice(0,8)+' · '+run.status+' · '+run.count;const line=document.createElement('div');line.className='catalog-line';line.append(p,deleteButton([run.id]));box.append(line);}
  for(const c of group.clones){const item=document.createElement('div');item.className='catalog-clone';const p=document.createElement('p');p.textContent='CLONE '+c.id.slice(0,8)+' · '+c.count+' trang · '+c.comparisons.length+' báo cáo · '+c.packages.length+' ZIP';item.append(p);
   const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='Chọn để PACK';b.onclick=async()=>{if(busy)return;await refresh();el('pack-clone').value=c.id;el('pack-clone').dispatchEvent(new Event('change'));el('pack').scrollIntoView();};item.append(b,deleteButton([c.id],'Xóa CLONE'));
   for(const r of c.comparisons){const a=document.createElement('a');a.className='pack-download';a.href='/comparison/'+r.id+'/report.html';a.target='_blank';a.rel='noopener noreferrer';a.textContent='COMPARE '+r.id.slice(0,8)+' · '+(r.similarity==null?'N/A':r.similarity.toFixed(2)+'%');const line=document.createElement('p');line.className='catalog-line';line.append(a,deleteButton([r.id]));item.append(line);}
   for(const p of c.packages){const line=document.createElement('p');line.className='catalog-line';line.append(link(p),deleteButton([p.id]));item.append(line);}box.append(item);
  }root.append(box);
 }
 el('catalog-status').textContent=root.children.length+' dự án có dữ liệu khảo sát';
}
async function catalog(){try{rows=await api('/api/workspace');drawCatalog();}catch(e){el('catalog-status').textContent=e.message;}}
el('catalog-refresh').onclick=catalog;el('catalog-search').oninput=drawCatalog;
document.addEventListener('cloner-clone-completed',()=>{void refresh();void catalog();});controls();refresh();catalog();
})();
