import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../dist/',import.meta.url));
const prefix='/';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp'};
export function serveMemoria(req,res) {
  const url=req.url.split('?')[0];
  if(url===prefix.slice(0,-1)){res.writeHead(308,{Location:prefix});res.end();return true;}
  if(!url.startsWith(prefix))return false;
  const name=url.slice(prefix.length)||'index.html';
  if(!['GET','HEAD'].includes(req.method)|| !(name==='index.html'||/^assets\/[\w.-]+$/.test(name))){
    res.writeHead(404);res.end();return true;
  }
  const file=path.join(root,name);
  stat(file).then(info=>{
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Content-Length':info.size,'Cache-Control':name==='index.html'?'no-cache':'public,max-age=31536000,immutable'});
    if(req.method==='HEAD')res.end();
    else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  }).catch(()=>{res.writeHead(404);res.end();});
  return true;
}
