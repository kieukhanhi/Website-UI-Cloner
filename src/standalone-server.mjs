import http from 'node:http';
import {readFile,realpath,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=await realpath(fileURLToPath(new URL('./website/',import.meta.url)));
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.gif':'image/gif','.webp':'image/webp','.avif':'image/avif','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.otf':'font/otf','.eot':'application/vnd.ms-fontobject','.mp4':'video/mp4','.webm':'video/webm','.mp3':'audio/mpeg','.ogg':'audio/ogg'};
const port=Number(process.env.PORT||8080);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');
http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; media-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'");
 if(req.headers.host!=='127.0.0.1:'+port||!['GET','HEAD'].includes(req.method)){res.writeHead(403);return res.end();}
 try{
 const name=decodeURIComponent((req.url||'/').split('?')[0]).slice(1)||'index.html';
 if(!/^(?:index\.html|(?:pages|states)\/[a-zA-Z0-9_-]+\.html|assets\/(?:css\/[a-f0-9]+\.css|js\/ui\.js|media\/[a-f0-9]+\.[a-z0-9]+))$/i.test(name))throw Error('Not allowed');
 const file=await realpath(path.join(root,name)),rel=path.relative(root,file);
 if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel)||!(await stat(file)).isFile())throw Error('Not allowed');
 res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(req.method==='HEAD'?undefined:await readFile(file));
 }catch{res.writeHead(404);res.end('Not found');}
}).listen(port,'127.0.0.1',()=>console.log('Open http://127.0.0.1:'+port));
