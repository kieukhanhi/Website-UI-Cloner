'use strict';
const $ = id => document.getElementById(id);
const key = 'website-ui-cloner.projects.v1';
const form = $('project-form');
let editing = null;
let projects = [];
function status(message, error = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
}
try {
  const raw = JSON.parse(localStorage.getItem(key) || '[]');
  if (Array.isArray(raw)) projects = raw.filter(p => p && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.url === 'string');
} catch { status('Không đọc được dữ liệu đã lưu.', true); }
function store(next) {
  try { localStorage.setItem(key, JSON.stringify(next)); projects = next; return true; }
  catch { status('Không thể lưu cấu hình trong trình duyệt.', true); return false; }
}
function validUrl(value) {
  const url = new URL(value.trim());
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Chỉ dùng URL HTTP/HTTPS không chứa thông tin đăng nhập.');
  return url.href;
}
function chosen(name) { return [...form.querySelectorAll('input[name="'+name+'"]:checked')].map(el => el.value); }
function scopeChanged() {
  const list = $('scope').value === 'list';
  $('urls-wrap').hidden = !list;
  $('urls').required = list;
}
function reset() { editing = null; HTMLFormElement.prototype.reset.call(form); scopeChanged(); $('save').textContent = 'Lưu dự án'; }
function load(p) {
  editing = p.id;
  for (const field of ['name','url','scope','mode','limit','depth']) $(field).value = p[field];
  $('urls').value = (p.urls || []).join('\n');
  for (const el of form.querySelectorAll('input[type=checkbox]')) el.checked = (p[el.name] || []).includes(el.value);
  scopeChanged(); $('save').textContent = 'Cập nhật dự án';
  $('name').focus(); status('Đang chỉnh sửa: ' + p.name);
}
function render() {
  $('project-count').textContent = projects.length;
  document.dispatchEvent(new Event('cloner-projects-changed'));
  const list = $('project-list'); list.replaceChildren();
  if (!projects.length) { const p = document.createElement('p'); p.textContent = 'Chưa có dự án. Hãy lưu cấu hình đầu tiên.'; list.append(p); return; }
  for (const project of projects) {
    const row = document.createElement('div'); row.className = 'project-row';
    const details = document.createElement('div'), title = document.createElement('b'), url = document.createElement('small');
    title.textContent = project.name; url.textContent = project.url; details.append(title,url);
    const buttons = document.createElement('div'); buttons.className = 'row-buttons';
    const edit = document.createElement('button'); edit.type='button'; edit.className='secondary'; edit.textContent='Chỉnh sửa'; edit.onclick=()=>load(project);
    const del = document.createElement('button'); del.type='button'; del.className='secondary'; del.textContent='Xóa';
    del.onclick=()=>{ if(confirm('Xóa cấu hình dự án '+project.name+'?') && store(projects.filter(p=>p.id!==project.id))) { if(editing===project.id) reset(); render(); status('Đã xóa cấu hình.'); } };
    buttons.append(edit,del); row.append(details,buttons); list.append(row);
  }
}
$('scope').addEventListener('change',scopeChanged);
$('reset').addEventListener('click',()=>{reset();status('Đã làm mới biểu mẫu.');});
form.addEventListener('submit',event=>{
  event.preventDefault();
  try {
    const name = $('name').value.trim(); if(!name) throw new Error('Nhập tên dự án.');
    const url = validUrl($('url').value);
    const scope = $('scope').value;
    const urls = scope === 'list' ? [...new Set($('urls').value.split(/\r?\n/).filter(s=>s.trim()).map(validUrl))] : [];
    if(scope==='list' && !urls.length) throw new Error('Nhập ít nhất một URL.');
    const viewport=chosen('viewport'), capture=chosen('capture');
    if(!viewport.length || !capture.length) throw new Error('Chọn ít nhất một kích thước và một loại dữ liệu.');
    const limit=Number($('limit').value), depth=Number($('depth').value);
    if(!Number.isInteger(limit)||limit<1||limit>500||!Number.isInteger(depth)||depth<0||depth>10) throw new Error('Giới hạn số trang hoặc độ sâu không hợp lệ.');
    const project={id:editing||crypto.randomUUID(),name,url,scope,urls,mode:$('mode').value,limit,depth,viewport,capture,updatedAt:new Date().toISOString()};
    const next=editing?projects.map(p=>p.id===editing?project:p):[...projects,project];
    if(store(next)){reset();render();status('Đã lưu cấu hình dự án.');}
  } catch(error){status(error instanceof TypeError?'URL không hợp lệ.':error.message,true);}
});
scopeChanged();render();
