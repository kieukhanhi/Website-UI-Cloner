// Shared selectors for capture and the generated offline runtime.
export const sliderSpecs=[
 {kind:'swiper',root:'.swiper,.swiper-container',track:'.swiper-wrapper',slide:'.swiper-slide',next:'.swiper-button-next',prev:'.swiper-button-prev',dots:'.swiper-pagination-bullet',active:'swiper-slide-active',dotActive:'swiper-pagination-bullet-active',duplicate:'.swiper-slide-duplicate'},
 {kind:'slick',root:'.slick-slider',track:'.slick-track',slide:'.slick-slide',next:'.slick-next',prev:'.slick-prev',dots:'.slick-dots li',active:'slick-current',dotActive:'slick-active',duplicate:'.slick-cloned'},
 {kind:'owl',root:'.owl-carousel',track:'.owl-stage',slide:'.owl-item',next:'.owl-next',prev:'.owl-prev',dots:'.owl-dot',active:'active',dotActive:'active',duplicate:'.cloned'},
 {kind:'bootstrap',root:'.carousel',track:'.carousel-inner',slide:'.carousel-item,.item',next:'[data-bs-slide="next"],[data-slide="next"],.carousel-control-next,.right.carousel-control',prev:'[data-bs-slide="prev"],[data-slide="prev"],.carousel-control-prev,.left.carousel-control',dots:'[data-bs-slide-to],[data-slide-to]',active:'active',dotActive:'active',duplicate:'.cloned'},
 {kind:'splide',root:'.splide',track:'.splide__list',slide:'.splide__slide',next:'.splide__arrow--next',prev:'.splide__arrow--prev',dots:'.splide__pagination__page',active:'is-active',dotActive:'is-active',duplicate:'.splide__slide--clone'},
 {kind:'glide',root:'.glide',track:'.glide__slides',slide:'.glide__slide',next:'[data-glide-dir=">"]',prev:'[data-glide-dir="<"]',dots:'[data-glide-dir^="="]',active:'glide__slide--active',dotActive:'glide__bullet--active',duplicate:'.glide__slide--clone'},
 {kind:'flickity',root:'.flickity-enabled',track:'.flickity-slider',slide:'*',next:'.flickity-prev-next-button.next',prev:'.flickity-prev-next-button.previous',dots:'.flickity-page-dots .dot,.flickity-page-dot',active:'is-selected',dotActive:'is-selected',duplicate:'.cloned'},
 {kind:'flexslider',root:'.flexslider',track:'.slides',slide:'li',next:'.flex-next',prev:'.flex-prev',dots:'.flex-control-paging li a,.flex-control-nav li a',active:'flex-active-slide',dotActive:'flex-active',duplicate:'.clone'},
 {kind:'bx',root:'.bx-wrapper',track:'.bxslider',slide:'*',next:'.bx-next',prev:'.bx-prev',dots:'.bx-pager-link',active:'active',dotActive:'active',duplicate:'.bx-clone'},
 {kind:'generic',root:'[data-ui-slider],[aria-roledescription="carousel"],.banner-slider,.hero-slider,.image-slider,.slider',track:'[data-slider-track],.slider-track,.slides,.slider-wrapper',slide:'[data-slide],.slide,.slider-item',next:'[data-slider-next],.slider-next',prev:'[data-slider-prev],.slider-prev',dots:'[data-slider-dot],.slider-dot',active:'active',dotActive:'active',duplicate:'.cloned'}
];
export async function captureSliders(page,{preload=true}={}){
 return page.evaluate(async ({specs,preload})=>{
  const result=[],urls=new Set(),roots=new Set(),maxImages=250;
  const add=s=>{try{const u=new URL(s,document.baseURI);if(s&&['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&urls.size<maxImages)urls.add(u.href);}catch{}};
  const srcset=s=>{if(s&&!s.startsWith('data:'))for(const part of s.split(','))add(part.trim().split(/\s+/)[0]);};
  const numeric=(v,min,max,fallback)=>{const n=Number(v);return v!==null&&v!==undefined&&v!==''&&Number.isFinite(n)&&n>=min&&n<=max?n:fallback;};
  for(const spec of specs)for(const root of document.querySelectorAll(spec.root)){
   if(roots.has(root)||result.length>=60)continue;
   const track=root.querySelector(spec.track);if(!track)continue;
   const slides=[...track.children].filter(el=>el.matches(spec.slide)&&!el.matches(spec.duplicate));
   if(slides.length<2)continue;
   roots.add(root);
   let options={},breakpoints={},instance;
   try{
    if(spec.kind==='swiper'){instance=root.swiper;options=instance?.originalParams||instance?.params||{};}
    if(spec.kind==='slick'){instance=root.slick;options=instance?.originalSettings||instance?.options||{};}
    if(spec.kind==='owl'){instance=window.jQuery?.(root).data('owl.carousel');options=instance?.options||{};}
    if(spec.kind==='bootstrap'){instance=window.bootstrap?.Carousel?.getInstance(root)||window.jQuery?.(root).data('bs.carousel');options=instance?._config||instance?.options||{};}
    if(spec.kind==='flexslider'){instance=window.jQuery?.(root).data('flexslider');options=instance?.vars||{};}
    if(spec.kind==='flickity'){instance=window.Flickity?.data(root);options=instance?.options||{};}
    const attr=root.getAttribute('data-'+spec.kind);
    if(attr)options={...JSON.parse(attr),...options};
   }catch{}
   const active=Math.max(0,slides.findIndex(s=>s.classList.contains(spec.active)||s.getAttribute('aria-current')==='true'));
   const gap=numeric(options.spaceBetween??options.margin,0,200,parseFloat(getComputedStyle(track).columnGap)||parseFloat(getComputedStyle(slides[0]).marginRight)||0);
   const measured=slides[0].getBoundingClientRect().width,available=(track.parentElement||root).getBoundingClientRect().width;
   const inferred=measured>0&&available>0?Math.max(1,Math.min(12,Math.round((available+gap)/(measured+gap)))):1;
   const perView=numeric(options.slidesPerView??options.slidesToShow??options.items??options.perPage??options.perView,1,12,inferred);
   const auto=options.autoplay??options.slideshow??options.autoPlay??options.auto;
   const explicitAuto=auto!==undefined?!!auto:root.matches('[data-bs-ride="carousel"],[data-ride="carousel"],[data-autoplay="true"],[data-autoplay="1"]');
   const autoInferred=auto===undefined&&!explicitAuto&&spec.kind!=='generic'&&!root.querySelector(spec.next+','+spec.prev+','+spec.dots);
   const delay=numeric(auto?.delay??options.autoplaySpeed??options.autoplayTimeout??options.slideshowSpeed??options.interval??(typeof auto==='number'?auto:null)??root.getAttribute('data-bs-interval')??root.getAttribute('data-interval'),250,60000,5000);
   const fade=options.effect==='fade'||options.fade===true||root.classList.contains('carousel-fade')||options.type==='fade'||options.animation==='fade';
   const loop=options.loop??options.infinite??options.wrapAround??options.wrap??root.getAttribute('data-loop')!=='false';
   const speed=numeric(options.speed??options.smartSpeed,0,3000,350);
   const minRules=options.breakpoints||options.responsive;
   if(minRules&&typeof minRules==='object'&&!Array.isArray(minRules))for(const [k,v] of Object.entries(minRules)){
    const bp=numeric(k,0,10000,null),n=numeric(v?.slidesPerView??v?.items??v?.perPage??v?.perView,1,12,null);
    if(bp!==null&&n!==null)breakpoints[bp]=n;
   }
   const maxRules=Array.isArray(options.responsive)?options.responsive.map(r=>({width:r.breakpoint,perView:r.settings?.slidesToShow})).filter(r=>Number.isFinite(r.width)&&Number.isFinite(r.perView)&&r.perView>=1&&r.perView<=12):[];
   const meta={kind:spec.kind,count:slides.length,active,perView,gap,autoplay:explicitAuto||autoInferred,autoInferred,delay,loop:!!loop,fade,speed,breakpoints,maxRules};
   root.setAttribute('data-clone-slider',JSON.stringify(meta));
   result.push(meta);
   for(const slide of slides){
    for(const el of [slide,...slide.querySelectorAll('img,source,[data-bg],[data-background],[data-background-image],[style]')]){
     for(const k of ['src','data-src','data-lazy','data-lazy-src','data-original','data-src-retina','data-bg','data-background','data-background-image','data-splide-lazy','data-flickity-lazyload'])add(el.getAttribute(k));
     for(const k of ['srcset','data-srcset','data-lazy-srcset','data-splide-lazy-srcset','data-flickity-lazyload-srcset'])srcset(el.getAttribute(k));
     const bg=getComputedStyle(el).backgroundImage;
     for(const m of bg.matchAll(/url\(["']?([^"')]+)["']?\)/g))add(m[1]);
    }
   }
  }
  // Image-only requests through the existing Playwright route and response collector.
  // Never click controls, invoke slider methods, or submit forms.
  if(preload&&urls.size){
   const tasks=[...urls].map(url=>new Promise(resolve=>{const img=new Image();img.onload=img.onerror=resolve;img.src=url;}));
   await Promise.race([Promise.allSettled(tasks),new Promise(r=>setTimeout(r,5000))]);
  }
  const unresolved=[...document.querySelectorAll('[class*="slider" i],[class*="carousel" i],rs-module')].filter(el=>!roots.has(el)&&!Array.from(roots).some(r=>r.contains(el)||el.contains(r))&&el.querySelectorAll('img').length>=2).slice(0,20).map(el=>({tag:el.tagName,id:el.id,className:el.getAttribute('class')?.slice(0,200)}));
  return {sliders:result,unresolved,requestedImages:preload?urls.size:0,limited:urls.size>=maxImages};
 },{specs:sliderSpecs,preload});
}
