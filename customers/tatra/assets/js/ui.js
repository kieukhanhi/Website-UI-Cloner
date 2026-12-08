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

/* Offline carousel adapter: existing markup and CSS are retained. */
(()=>{
'use strict';
const specs=[{"kind":"swiper","root":".swiper,.swiper-container","track":".swiper-wrapper","slide":".swiper-slide","next":".swiper-button-next","prev":".swiper-button-prev","dots":".swiper-pagination-bullet","active":"swiper-slide-active","dotActive":"swiper-pagination-bullet-active","duplicate":".swiper-slide-duplicate"},{"kind":"slick","root":".slick-slider","track":".slick-track","slide":".slick-slide","next":".slick-next","prev":".slick-prev","dots":".slick-dots li","active":"slick-current","dotActive":"slick-active","duplicate":".slick-cloned"},{"kind":"owl","root":".owl-carousel","track":".owl-stage","slide":".owl-item","next":".owl-next","prev":".owl-prev","dots":".owl-dot","active":"active","dotActive":"active","duplicate":".cloned"},{"kind":"bootstrap","root":".carousel","track":".carousel-inner","slide":".carousel-item,.item","next":"[data-bs-slide=\"next\"],[data-slide=\"next\"],.carousel-control-next,.right.carousel-control","prev":"[data-bs-slide=\"prev\"],[data-slide=\"prev\"],.carousel-control-prev,.left.carousel-control","dots":"[data-bs-slide-to],[data-slide-to]","active":"active","dotActive":"active","duplicate":".cloned"},{"kind":"splide","root":".splide","track":".splide__list","slide":".splide__slide","next":".splide__arrow--next","prev":".splide__arrow--prev","dots":".splide__pagination__page","active":"is-active","dotActive":"is-active","duplicate":".splide__slide--clone"},{"kind":"glide","root":".glide","track":".glide__slides","slide":".glide__slide","next":"[data-glide-dir=\">\"]","prev":"[data-glide-dir=\"<\"]","dots":"[data-glide-dir^=\"=\"]","active":"glide__slide--active","dotActive":"glide__bullet--active","duplicate":".glide__slide--clone"},{"kind":"flickity","root":".flickity-enabled","track":".flickity-slider","slide":"*","next":".flickity-prev-next-button.next","prev":".flickity-prev-next-button.previous","dots":".flickity-page-dots .dot,.flickity-page-dot","active":"is-selected","dotActive":"is-selected","duplicate":".cloned"},{"kind":"flexslider","root":".flexslider","track":".slides","slide":"li","next":".flex-next","prev":".flex-prev","dots":".flex-control-paging li a,.flex-control-nav li a","active":"flex-active-slide","dotActive":"flex-active","duplicate":".clone"},{"kind":"bx","root":".bx-wrapper","track":".bxslider","slide":"*","next":".bx-next","prev":".bx-prev","dots":".bx-pager-link","active":"active","dotActive":"active","duplicate":".bx-clone"},{"kind":"generic","root":"[data-ui-slider],[aria-roledescription=\"carousel\"],.banner-slider,.hero-slider,.image-slider,.slider","track":"[data-slider-track],.slider-track,.slides,.slider-wrapper","slide":"[data-slide],.slide,.slider-item","next":"[data-slider-next],.slider-next","prev":"[data-slider-prev],.slider-prev","dots":"[data-slider-dot],.slider-dot","active":"active","dotActive":"active","duplicate":".cloned"}];
const roots=new Set();
for(const spec of specs)for(const root of document.querySelectorAll(spec.root)){
 if(roots.has(root))continue;
 const track=root.querySelector(spec.track);if(!track)continue;
 const slides=[...track.children].filter(el=>el.matches(spec.slide)&&!el.matches(spec.duplicate));
 if(slides.length<2)continue;roots.add(root);
 let config={};try{config=JSON.parse(root.dataset.cloneSlider||'{}');}catch{}
 const number=(v,f,min,max)=>Number.isFinite(Number(v))&&v!==null&&v!==''?Math.max(min,Math.min(max,Number(v))):f;
 let index=number(config.active,Math.max(0,slides.findIndex(s=>s.classList.contains(spec.active))),0,slides.length-1);
 const initialWidth=slides[0].getBoundingClientRect().width,viewport=track.parentElement||root;
 const gap=number(config.gap,parseFloat(getComputedStyle(track).columnGap)||parseFloat(getComputedStyle(slides[0]).marginRight)||0,0,200);
 const inferred=initialWidth>0?Math.max(1,Math.round((viewport.clientWidth+gap)/(initialWidth+gap))):1;
 const initialPer=number(config.perView,inferred,1,12);
 const fade=config.fade===true||root.classList.contains('carousel-fade');
 const single=fade;
 const loop=config.loop!==false,delay=number(config.delay,number(root.getAttribute('data-bs-interval'),5000,250,60000),250,60000),speed=number(config.speed,350,0,3000);
 const autoplay=config.autoplay===true||(!root.dataset.cloneSlider&&root.matches('[data-bs-ride="carousel"],[data-ride="carousel"],[data-autoplay="true"]'));
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const dots=[...root.querySelectorAll(spec.dots)];
 const prev=[...root.querySelectorAll(spec.prev)],next=[...root.querySelectorAll(spec.next)];
 if(root.id){for(const el of document.querySelectorAll('[data-bs-target],[data-target],[aria-controls]')){if(root.contains(el))continue;const target=el.getAttribute('data-bs-target')||el.getAttribute('data-target')||el.getAttribute('aria-controls');if(target!==root.id&&target!=='#'+root.id)continue;if(el.matches(spec.next))next.push(el);if(el.matches(spec.prev))prev.push(el);if(el.matches(spec.dots))dots.push(el);}}
 // Cloned loop items are redundant; keep originals and original control styling.
 for(const child of [...track.children])if(child.matches(spec.duplicate))child.remove();
 root.dataset.cloneSliderReady='true';
 let count=1,paused=false,focused=false,timer=null,startX=null,swiped=false;
 const set=(node,key,val)=>node.style.setProperty(key,val,'important');
 function perView(){
  let n=initialPer;
  for(const [w,v] of Object.entries(config.breakpoints||{}).sort((a,b)=>Number(a[0])-Number(b[0])))if(innerWidth>=Number(w))n=number(v,n,1,12);
  for(const r of [...(config.maxRules||[])].sort((a,b)=>b.width-a.width))if(innerWidth<r.width)n=number(r.perView,n,1,12);
  return (single||spec.kind==='bootstrap')?1:Math.max(1,Math.min(slides.length,n));
 }
 function render(animate=false){
  count=perView();const last=Math.max(0,slides.length-Math.floor(count));
  index=Math.max(0,Math.min(index,last));
  if(single){
   set(track,'transform','none');set(track,'width','100%');
   if(fade){set(track,'display','grid');set(track,'position','relative');}
   slides.forEach((slide,i)=>{
    const active=i===index;
    slide.classList.toggle(spec.active,active);slide.hidden=!fade&&!active;
    slide.setAttribute('aria-hidden',String(!active));
    set(slide,'transform','none');
    if(fade){set(slide,'display','block');set(slide,'float','none');set(slide,'margin','0');set(slide,'grid-area','1 / 1');set(slide,'position','relative');set(slide,'width','100%');set(slide,'opacity',active?'1':'0');set(slide,'pointer-events',active?'auto':'none');set(slide,'transition',animate&&!reduced?'opacity '+speed+'ms ease':'none');}
    else{set(slide,'display',active?'block':'none');set(slide,'width','100%');}
   });
  }else{
   set(viewport,'overflow','hidden');set(track,'overflow','visible');set(track,'display','flex');set(track,'position','relative');set(track,'left','0');set(track,'width','100%');set(track,'gap',gap+'px');
   const width=Math.max(1,(viewport.clientWidth-gap*(count-1))/count);
   slides.forEach((slide,i)=>{
    slide.hidden=false;set(slide,'display','block');set(slide,'position','relative');set(slide,'left','auto');set(slide,'right','auto');set(slide,'transform','none');set(slide,'margin-inline','0');set(slide,'float','none');set(slide,'margin-left','0');set(slide,'margin-right','0');set(slide,'flex','0 0 '+width+'px');set(slide,'width',width+'px');
    const visible=i>=index&&i<index+count;slide.classList.toggle(spec.active,i===index||(spec.kind==='owl'&&visible));
    if(spec.kind==='slick')slide.classList.toggle('slick-active',visible);
    if(spec.kind==='swiper'){slide.classList.toggle('swiper-slide-next',i===index+1);slide.classList.toggle('swiper-slide-prev',i===index-1);}
    slide.setAttribute('aria-hidden',String(!visible));
   });
   set(track,'transition',animate&&!reduced?'transform '+speed+'ms ease':'none');
   set(track,'transform','translate3d('+(-index*(width+gap))+'px,0,0)');
  }
  dots.forEach((dot,i)=>{const active=i===index;dot.classList.toggle(spec.dotActive,active);dot.setAttribute('aria-current',String(active));});
  for(const [controls,disabled] of [[prev,!loop&&index===0],[next,!loop&&index>=last]])for(const el of controls){el.setAttribute('aria-disabled',String(disabled));if('disabled'in el)el.disabled=disabled;for(const cls of ['swiper-button-disabled','slick-disabled','disabled','is-disabled'])if(el.classList.contains(cls)||disabled)el.classList.toggle(cls,disabled);}
  root.dataset.cloneSliderIndex=String(index);
 }
 function go(i){const last=Math.max(0,slides.length-Math.floor(count));index=loop?(i<0?last:i>last?0:i):Math.max(0,Math.min(i,last));render(true);}
 function bind(el,fn){el.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();fn();restart();});}
 prev.forEach(el=>bind(el,()=>go(index-1)));next.forEach(el=>bind(el,()=>go(index+1)));dots.forEach((el,i)=>bind(el,()=>go(number(el.getAttribute('data-bs-slide-to')??el.getAttribute('data-slide-to'),i,0,slides.length-1))));
 function restart(){clearInterval(timer);if(autoplay&&!reduced&&!window.__CLONER_COMPARE__&&!paused&&!focused&&!document.hidden)timer=setInterval(()=>{go(index+1);},delay);}
 root.addEventListener('mouseenter',()=>{paused=true;restart();});root.addEventListener('mouseleave',()=>{paused=false;restart();});
 root.addEventListener('focusin',()=>{focused=true;restart();});root.addEventListener('focusout',e=>{if(!root.contains(e.relatedTarget)){focused=false;restart();}});
 root.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key)||e.target.matches('input,textarea,select'))return;e.preventDefault();go(index+(e.key==='ArrowRight'?1:-1));restart();});
 root.addEventListener('touchstart',e=>{startX=e.touches[0]?.clientX;swiped=false;},{passive:true});
 root.addEventListener('touchend',e=>{if(startX===null)return;const dx=(e.changedTouches[0]?.clientX??startX)-startX;startX=null;if(Math.abs(dx)>45){swiped=true;go(index+(dx<0?1:-1));restart();setTimeout(()=>swiped=false,400);}},{passive:true});
 root.addEventListener('click',e=>{if(swiped){e.preventDefault();e.stopImmediatePropagation();swiped=false;}},true);
 document.addEventListener('visibilitychange',restart);
 window.addEventListener('resize',()=>render(false));
 render(false);restart();
}
})();
