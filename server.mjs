import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {spawn} from 'node:child_process';
const root = fileURLToPath(new URL('.', import.meta.url));
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json'};
const server = http.createServer(async (req,res) => {
  try {
    const requestPath = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const file = path.resolve(root, '.' + (requestPath === '/' ? '/index.html' : requestPath));
    if (!file.startsWith(root) || requestPath.includes('..') || !['/index.html','/src/app.js','/src/model.js','/src/workspace.js','/src/style.css'].includes(requestPath === '/' ? '/index.html' : requestPath)) { res.writeHead(404); res.end(); return; }
    const body = await readFile(file);
    res.writeHead(200,{'Content-Type':mime[path.extname(file)] || 'text/plain','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; connect-src 'none'; object-src 'none'; base-uri 'none'"});
    res.end(body);
  } catch { res.writeHead(404); res.end('Not found'); }
});
server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'Порт 4173 уже занят. Если RM X запущен, откройте http://127.0.0.1:4173 в том же браузере.':error.message);process.exitCode=1;});
server.listen(4173,'127.0.0.1',()=>{console.log('RM X: http://127.0.0.1:4173');if(process.argv.includes('--open'))spawn('open',['http://127.0.0.1:4173'],{stdio:'ignore'});});
