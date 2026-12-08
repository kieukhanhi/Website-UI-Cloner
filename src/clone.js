import {load} from 'cheerio';
import {sliderSpecs} from './slider.js';
import postcss from 'postcss';
import valueParser from 'postcss-value-parser';
import {mkdir,readFile,writeFile,readdir,realpath,stat,copyFile} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const capturePath=/^captures\/\d{4,}-\d{3,4}$/;
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,16);
const posix=path.posix;
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const writeJson=(p,v)=>writeFile(p,JSON.stringify(v,null,2),'utf8');
const urlKey=(s,base)=>{if(typeof s!=='string'||!s.trim())return null;try{const u=new URL(s,base);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return null;u.hash='';return u.href;}catch{return null;}};
function rel(from,to){return posix.relative(posix.dirname(from),to)||posix.basename(to);}
async function inside(root,relative){
  const base=await realpath(root), resolved=await realpath(path.join(base,relative));
  const diff=path.relative(base,resolved);
  if(!diff||diff.startsWith('..'+path.sep)||diff==='..'||path.isAbsolute(diff))throw Error('Invalid workspace path');
  if(!(await stat(resolved)).isFile())throw Error('Expected a file');
  return resolved;
}
async function readManifest(workspace,id){
  if(typeof id!=='string'||!uuid.test(id))throw Error('Invalid capture ID');
  const folder=path.join(workspace,id);
  const manifest=await json(await inside(workspace,id+'/manifest.json'));
  if(manifest.id!==id||manifest.type!=='capture'||manifest.status!=='completed'||!Array.isArray(manifest.captures))throw Error('Choose a completed CAPTURE job');
  return {folder,manifest};
}
export async function listCaptures(workspace){
  const dirs=await readdir(workspace,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
  const rows=[];
  for(const d of dirs){if(!d.isDirectory()||!uuid.test(d.name))continue;
    try{const {manifest:m}=await readManifest(workspace,d.name);const n=m.captures.filter(c=>capturePath.test(c.path||'')&&['ok','partial'].includes(c.status)).length;
      if(n)rows.push({id:d.name,name:m.config?.name||'Project',url:m.config?.url||'',count:n});
    }catch{/* incomplete or unrelated job */}
  }
  return rows;
}
const extFor=m=>({'text/css':'.css','image/png':'.png','image/jpeg':'.jpg','image/webp':'.webp','image/avif':'.avif','image/svg+xml':'.svg','image/gif':'.gif','image/x-icon':'.ico','image/vnd.microsoft.icon':'.ico','font/woff2':'.woff2','font/woff':'.woff','font/ttf':'.ttf','font/otf':'.otf','application/font-woff':'.woff','application/vnd.ms-fontobject':'.eot','video/mp4':'.mp4','video/webm':'.webm','audio/mpeg':'.mp3','audio/ogg':'.ogg'})[m]||'.bin';
const dataOK=s=>/^data:(?:image\/(?:png|jpeg|gif|webp|avif|svg\+xml)|font\/(?:woff2?|ttf|otf));/i.test(s);
const normalized=s=>String(s||'').trim();
function pageFile(url,first){
  if(first)return 'index.html';
  const u=new URL(url), slug=u.pathname.split('/').filter(Boolean).map(x=>x.replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,48)).filter(Boolean).slice(-3).join('-')||'page';
  return 'pages/'+slug+'-'+hash(url)+'.html';
}
export async function cloneCapture(workspace,id,{onProgress=()=>{}}={}){
  const {folder,manifest}=await readManifest(workspace,id);
  const captures=[], warnings=[], warn=(type,detail,page)=>{if(warnings.length<20000)warnings.push({type,detail:String(detail).slice(0,500),page});};
  for(const c of manifest.captures.slice(0,5000)){
    if(!capturePath.test(c.path||'')||!['ok','partial'].includes(c.status))continue;
    try{
      const meta=await json(await inside(folder,c.path+'/meta.json'));
      const source=urlKey(meta.url||c.url);if(!source)throw Error('Invalid captured URL');
      const dom=await inside(folder,c.path+'/dom.html');
      captures.push({c,meta,source,dom});
    }catch(e){warn('capture-skipped',e.message,c.url);}
  }
  if(!captures.length)throw Error('No usable DOM captures. Capture HTML / DOM / CSS first.');
  const jobId=randomUUID(), jobFolder=path.join(workspace,jobId), out=path.join(jobFolder,'website');
  for(const dir of ['assets/css','assets/media','assets/js','pages','states'])await mkdir(path.join(out,dir),{recursive:true});
  const runtime=await readFile(fileURLToPath(new URL('./clone-runtime.js',import.meta.url)),'utf8');
  const slidersRuntime=(await readFile(fileURLToPath(new URL('./slider-runtime.js',import.meta.url)),'utf8')).replace('/* SLIDER_SPECS */[]',JSON.stringify(sliderSpecs));
  await writeFile(path.join(out,'assets/js/ui.js'),runtime+'\n'+slidersRuntime);
  const groups=new Map(), pageMap=new Map();
  for(const item of captures){if(!groups.has(item.source))groups.set(item.source,[]);groups.get(item.source).push(item);}
  const home=urlKey(manifest.config?.url);
  const ordered=[...groups.keys()].sort((a,b)=>Number(b===home)-Number(a===home));
  ordered.forEach((u,i)=>pageMap.set(u,pageFile(u,i===0)));
  for(const item of captures){const alias=urlKey(item.c.url);if(alias&&!pageMap.has(alias))pageMap.set(alias,pageMap.get(item.source));}
  // Collect resources across every viewport before rewriting any page or stylesheet.
  const assets=new Map(), cssFallback=new Map(), byCapture=new Map();
  for(const item of captures){
    let rows=[];try{rows=await json(await inside(folder,item.c.path+'/assets.json'));}catch(e){warn('asset-index',e.message,item.source);}
    for(const row of Array.isArray(rows)?rows:[]){
      const key=urlKey(row.url);if(!key||row.status!=='ok'||!/^assets\/[a-f0-9]{64}\.[a-z0-9]+$/i.test(row.file||''))continue;
      if(row.type==='script'||/javascript|ecmascript/i.test(row.mime||''))continue;
      const mime=String(row.mime||'').toLowerCase();
      const style=row.type==='stylesheet'||mime==='text/css';
      if(!style&&!['image','font','media'].includes(row.type)&&! /^(image|font|video|audio)\//.test(mime))continue;
      try{
        const source=await inside(folder,row.file);
        const hint=posix.extname(new URL(key).pathname).toLowerCase();
        const ext=extFor(mime)==='.bin'&&/^\.(?:png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf|eot|mp4|webm|mp3|ogg)$/.test(hint)?hint:extFor(mime);
        const dest=style?'assets/css/'+hash(key)+'.css':'assets/media/'+posix.basename(row.file).split('.')[0]+ext;
        if(!assets.has(key))assets.set(key,{source,dest,style,mime,key});
      }catch(e){warn('asset-missing',row.url,item.source);}
    }
    let styleData=null;
    try{styleData=await json(await inside(folder,item.c.path+'/styles.json'));}catch{}
    byCapture.set(item,styleData);
    for(const sheet of styleData?.sheets||[]){
      const key=urlKey(sheet.href,item.source);if(sheet.href&&key&&typeof sheet.rules==='string'&&!assets.has(key)){
        cssFallback.set(key,sheet.rules);assets.set(key,{dest:'assets/css/'+hash(key)+'.css',style:true,key});
      }
    }
  }
  function mapResource(raw,base,from,report=true){
    const s=normalized(raw);if(!s)return null;
    if(s.startsWith('#')||dataOK(s))return s;
    const key=urlKey(s,base), a=assets.get(key);
    if(a){let fragment='';try{fragment=new URL(s,base).hash;}catch{}return rel(from,a.dest)+fragment;}
    if(report)warn('missing-resource',s,base);
    return null;
  }
  function rewriteValues(value,base,from){
    const parsed=valueParser(value);
    parsed.walk(node=>{
      if(node.type==='function'&&node.value.toLowerCase()==='url'){
        const raw=node.nodes.length===1?node.nodes[0].value:valueParser.stringify(node.nodes);
        const mapped=mapResource(raw,base,from);
        node.nodes=[{type:'string',quote:'"',value:mapped||'data:,'}];return false;
      }
      if(node.type==='function'&&/^(?:-webkit-)?image-set$/i.test(node.value)){
        for(const n of node.nodes)if(n.type==='string')n.value=mapResource(n.value,base,from)||'data:,';
      }
    });return parsed.toString();
  }
  function rewriteCss(css,base,from){
    try{
      const root=postcss.parse(css);
      root.walkDecls(d=>{d.value=rewriteValues(d.value,base,from);if(/^(?:behavior|-moz-binding)$/i.test(d.prop)||/expression\s*\(/i.test(d.value))d.remove();});
      root.walkAtRules('import',rule=>{
        const parsed=valueParser(rule.params), first=parsed.nodes.find(n=>n.type!=='space'&&n.type!=='comment');
        if(!first){rule.remove();return;}
        const raw=first.type==='function'&&first.value.toLowerCase()==='url'?(first.nodes.length===1?first.nodes[0].value:valueParser.stringify(first.nodes)):first.type==='string'?first.value:null;
        const key=urlKey(raw,base),a=assets.get(key);
        if(!raw||!a?.style){warn('missing-css-import',raw,base);rule.remove();return;}
        Object.assign(first,{type:'string',quote:'"',value:rel(from,a.dest)});delete first.nodes;rule.params=parsed.toString();
      });
      root.walkComments(c=>{if(/sourceMappingURL/i.test(c.text))c.remove();});
      return root.toString();
    }catch(e){warn('css-parse',e.message,base);return '';}
  }
  const copied=new Set();
  for(const a of assets.values()){
    if(copied.has(a.dest))continue;
    try{
      if(a.style){const source=a.source?await readFile(a.source,'utf8'):cssFallback.get(a.key);await writeFile(path.join(out,a.dest),rewriteCss(source,a.key,a.dest),'utf8');}
      else if(a.mime==='image/svg+xml'){
        // Treat SVG as inert image: remove executable and embedded content.
        const svg=load(await readFile(a.source,'utf8'),{xmlMode:true});
        svg('script,foreignObject,iframe,object,embed,animate,animateTransform,set').remove();
        svg('*').each((_,node)=>{for(const [k,v] of Object.entries(node.attribs||{})){if(/^on/i.test(k)||(/^(?:href|xlink:href)$/i.test(k)&&!v.startsWith('#'))||/url\s*\(/i.test(v)&&!/^url\(\s*#[^)]*\)$/i.test(v))svg(node).removeAttr(k);}});
        svg('style').remove();await writeFile(path.join(out,a.dest),svg.xml(),'utf8');
      }else await copyFile(a.source,path.join(out,a.dest));
      copied.add(a.dest);
    }catch(e){warn('asset-copy',e.message,a.key);}
  }
  function mapLink(raw,base,from){
    const s=normalized(raw);if(!s)return '#';
    if(s.startsWith('#'))return s;
    const key=urlKey(s,base),target=pageMap.get(key);
    if(target){const u=new URL(s,base);return rel(from,target)+u.hash;}
    warn('unmapped-link',s,base);return '#';
  }
  function rewriteSrcset(raw,base,from){
    if(/^data:/i.test(raw.trim())){warn('srcset-data', 'Data srcset omitted; original src retained',base);return '';}
    return raw.split(',').map(entry=>{const [u,...descriptor]=entry.trim().split(/\s+/);const mapped=mapResource(u,base,from);return mapped?[mapped,...descriptor].join(' '):'';}).filter(Boolean).join(', ');
  }
  const pages=[],states=[];
  async function render(item,dest,isState){
    const $=load(await readFile(item.dom,'utf8'));
    const base=urlKey($('base[href]').first().attr('href'),item.source)||item.source;
    // Promote captured lazy media before the ordinary URL rewrite, including placeholders.
    const sliderRoots=new Set();
    for(const spec of sliderSpecs)$(spec.root).each((_,element)=>{
      if(sliderRoots.has(element))return;
      const root=$(element),track=root.find(spec.track).first();
      const slides=track.children(spec.slide).not(spec.duplicate);
      if(slides.length<2)return;
      sliderRoots.add(element);
      if(!root.attr('data-clone-slider'))warn('slider-inferred',spec.kind+' settings inferred from legacy capture; recapture for better results',item.source);
      // Do not leave duplicate lazy images or remote URL attributes active in the output.
      slides.each((_,slide)=>{
        const nodes=$(slide).find('img,source,[data-bg],[data-background],[data-background-image]').addBack();
        nodes.each((_,el)=>{
          const node=$(el),tag=String(el.name||'').toLowerCase();
          if(tag==='img'||tag==='source'){
            for(const k of ['data-src','data-lazy','data-lazy-src','data-original','data-splide-lazy','data-flickity-lazyload']){
              const raw=node.attr(k);
              if(raw&&mapResource(raw,base,dest,false)){node.attr('src',raw);break;}
            }
            for(const k of ['data-srcset','data-lazy-srcset','data-splide-lazy-srcset','data-flickity-lazyload-srcset']){
              const raw=node.attr(k);if(raw&&rewriteSrcset(raw,base,dest)){node.attr('srcset',raw);break;}
            }
          }
          for(const k of ['data-bg','data-background','data-background-image']){
            const raw=node.attr(k);
            if(raw&&mapResource(raw,base,dest,false)){node.attr('style',(node.attr('style')||'')+';background-image:url('+JSON.stringify(raw)+')');break;}
          }
        });
      });
    });
    const scripts=$('script').length;
    if(scripts)warn('original-js-disabled',scripts+' script elements removed; local UI runtime used',item.source);
    $('script,base,iframe,frame,frameset,object,embed,applet,portal,noscript').remove();
    $('meta[http-equiv]').remove();
    $('link').each((_,el)=>{
      const node=$(el), kind=normalized(node.attr('rel')).toLowerCase().split(/\s+/);
      if(!kind.some(k=>['stylesheet','icon','shortcut','apple-touch-icon'].includes(k))){node.remove();return;}
      const mapped=mapResource(node.attr('href'),base,dest);
      if(!mapped){node.remove();return;}node.attr('href',mapped).removeAttr('integrity crossorigin referrerpolicy');
    });
    $('style').each((_,el)=>{$(el).text(rewriteCss($(el).html()||'',base,dest));});
    $('*').each((_,el)=>{
      const node=$(el), tag=String(el.name||'').toLowerCase();
      for(const [k,v] of Object.entries(el.attribs||{})){
        const key=k.toLowerCase();
        if(/^on/i.test(key)||['srcdoc','ping','formaction','formmethod','formtarget','integrity','nonce','autofocus','download','target','action','method','manifest','codebase','archive','data'].includes(key)){node.removeAttr(k);continue;}
        if(key==='style'){node.attr(k,rewriteValues(v,base,dest));continue;}
        if(key==='srcset'||key==='imagesrcset'){const mapped=rewriteSrcset(v,base,dest);if(mapped)node.attr(k,mapped);else node.removeAttr(k);continue;}
        if(['src','poster','background','xlink:href'].includes(key)||key==='href'&&!['a','area','link'].includes(tag)){
          const mapped=mapResource(v,base,dest);if(mapped)node.attr(k,mapped);else node.removeAttr(k);continue;
        }
        if(key==='href'&&['a','area'].includes(tag)){node.attr(k,mapLink(v,base,dest));continue;}
        if(/url\s*\(/i.test(v)&&['fill','stroke','filter','clip-path','mask','marker-start','marker-end','marker-mid'].includes(key))node.attr(k,rewriteValues(v,base,dest));
      }
      if(['img','source'].includes(tag)){
        if(!node.attr('src'))for(const k of ['data-src','data-lazy-src','data-original']){const m=mapResource(node.attr(k),base,dest,false);if(m){node.attr('src',m);break;}}
        if(!node.attr('srcset')&&node.attr('data-srcset')){const m=rewriteSrcset(node.attr('data-srcset'),base,dest);if(m)node.attr('srcset',m);}
        node.removeAttr('loading');
      }
      if(tag==='input')node.removeAttr('value checked');
      if(tag==='textarea')node.text('');
      if(tag==='form')node.attr('data-clone-form','blocked').attr('action','#');
      if(tag==='a'&&node.attr('href')==='#'&&!(node.attr('data-bs-toggle')||node.attr('data-toggle')))node.attr('data-clone-unmapped','');
    });
    $('head').prepend('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:; font-src \'self\' data:; media-src \'self\' data:; connect-src \'none\'; form-action \'none\'; base-uri \'none\'; object-src \'none\'">');
    if(!$('meta[name=viewport]').length)$('head').append('<meta name="viewport" content="width=device-width, initial-scale=1">');
    $('body').append($('<script></script>').attr('src',rel(dest,'assets/js/ui.js')).attr('defer',''));
    await writeFile(path.join(out,dest),$.html(),'utf8');
    const row={url:item.source,file:dest,width:item.c.width,label:item.meta.label||'default',scriptsRemoved:scripts,sliders:sliderRoots.size};
    (isState?states:pages).push(row);
  }
  let done=0;
  for(const url of ordered){
    const group=groups.get(url);
    group.sort((a,b)=>Number((b.meta.label||'default')==='default')-Number((a.meta.label||'default')==='default')||Number(b.c.width)-Number(a.c.width));
    await render(group[0],pageMap.get(url),false);
    const others=group.slice(1);
    for(const item of others){
      // Keep alternate responsive DOM and manual snapshots for review, rather than hide differences.
      const name='states/'+hash(url)+'-'+item.c.path.split('/').pop()+'.html';
      await render(item,name,true);
    }
    onProgress(++done,ordered.length);
  }
  const report={id:jobId,type:'clone',status:'completed',captureId:id,folder:out,pages,states,assets:copied.size,warnings,notes:['Original scripts not executed; common UI interactions recreated locally.','Main page uses widest default capture; responsive CSS retained. Alternate captures exported under states/.','Uncaptured links and backend-dependent actions are disabled; no automatic visual fidelity score.']};
  await writeJson(path.join(jobFolder,'manifest.json'),report);
  await writeJson(path.join(out,'clone-report.json'),report);
  await writeFile(path.join(out,'README.txt'),'Website UI Cloner - standalone HTML/CSS/JS\nServe this folder using a local static HTTP server (not file://).\nOpen index.html. See clone-report.json for limitations. No backend or original JavaScript included. Review authorization and sensitive content before sharing.\n','utf8');
  return report;
}
export function createCloneJobs(workspace){
  const jobs=new Map();
  function start(captureId){
    if(!uuid.test(String(captureId)))throw Error('Invalid capture ID');
    if([...jobs.values()].some(j=>j.status==='running'))throw Error('A CLONE job is already running');
    const id=randomUUID(),j={id,status:'running',done:0,total:0};jobs.set(id,j);
    void cloneCapture(workspace,captureId,{onProgress:(done,total)=>Object.assign(j,{done,total})}).then(report=>Object.assign(j,{status:'completed',report})).catch(e=>Object.assign(j,{status:'failed',error:String(e.message).slice(0,500)}));
    return j;
  }
  return {start,isBusy:()=>[...jobs.values()].some(j=>j.status==='running'),get:id=>jobs.get(id),list:()=>listCaptures(workspace)};
}
