/* Local interaction adapter. Original site scripts are never executed. */
(()=>{
'use strict';
function targetFor(el){
  let selector=el.getAttribute('data-bs-target')||el.getAttribute('data-target')||el.getAttribute('aria-controls');
  if(selector&&!selector.startsWith('#')&&el.hasAttribute('aria-controls'))selector='#'+selector;
  if(!selector){const href=el.getAttribute('href');if(href?.startsWith('#')&&href.length>1)selector=href;}
  if(!selector?.startsWith('#'))return null;
  try{return document.getElementById(selector.slice(1));}catch{return null;}
}
function display(node,show,kind){
  if(!node)return;
  node.hidden=!show;node.classList.toggle('show',show);
  if(kind==='modal'){node.classList.toggle('active',show);node.setAttribute('aria-hidden',String(!show));node.style.display=show?'block':'none';}
}
document.addEventListener('submit',e=>e.preventDefault());
document.addEventListener('click',e=>{
  const el=e.target.closest('button,a,[role=button],[role=tab],[data-toggle],[data-bs-toggle],[aria-expanded]');
  if(!el)return;
  const type=el.getAttribute('data-bs-toggle')||el.getAttribute('data-toggle')||(el.getAttribute('role')==='tab'?'tab':'');
  const target=targetFor(el);
  const dismiss=el.getAttribute('data-bs-dismiss')||el.getAttribute('data-dismiss');
  if(dismiss==='modal'){e.preventDefault();display(el.closest('.modal,[role=dialog]'),false,'modal');return;}
  if(type==='tab'||type==='pill'){
    if(!target)return;e.preventDefault();
    const group=el.closest('[role=tablist],.nav,.tabs');
    if(group)for(const t of group.querySelectorAll('[role=tab],[data-toggle=tab],[data-bs-toggle=tab],[data-bs-toggle=pill]')){
      const p=targetFor(t);if(p&&p!==target){p.classList.remove('active','show');p.hidden=true;}
      t.classList.toggle('active',t===el);t.setAttribute('aria-selected',String(t===el));
    }
    target.classList.add('active','show');target.hidden=false;return;
  }
  if(type==='modal'&&target){e.preventDefault();display(target,true,'modal');return;}
  if(type==='dropdown'){
    const menu=target||el.parentElement?.querySelector('.dropdown-menu,[role=menu]');
    if(menu){e.preventDefault();const show=el.getAttribute('aria-expanded')!=='true';el.setAttribute('aria-expanded',String(show));display(menu,show,'dropdown');}return;
  }
  if((type==='collapse'||el.hasAttribute('aria-expanded'))&&target){
    e.preventDefault();const show=el.getAttribute('aria-expanded')!=='true';el.setAttribute('aria-expanded',String(show));display(target,show,'collapse');return;
  }
  if(el.hasAttribute('data-clone-unmapped'))e.preventDefault();
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')for(const node of document.querySelectorAll('.modal.show,[role=dialog].show'))display(node,false,'modal');
});
})();
