import http from 'node:http';
import { memoriaSockets } from './rooms.mjs';
import { serveMemoria } from './static.mjs';

const game = memoriaSockets();
const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, {'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify({ok:true,game:'MEMORIA'}));
  } else if (!serveMemoria(req, res)) {
    res.writeHead(404); res.end();
  }
});
const allowedOrigins = new Set(['https://memoria.mininni-games.com', process.env.RENDER_EXTERNAL_URL,
  ...(process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim())].filter(Boolean));
server.on('upgrade', (req, socket, head) => {
  const local = process.env.NODE_ENV !== 'production' && /^http:\/\/(?:localhost|127\.0\.0\.1)(?::[0-9]+)?$/.test(req.headers.origin || '');
  if (req.url !== '/memoria/ws' || !(local || allowedOrigins.has(req.headers.origin)) || game.wss.clients.size >= 200) {
    socket.destroy(); return;
  }
  game.wss.handleUpgrade(req,socket,head,ws=>game.wss.emit('connection',ws,req));
});
server.listen(Number(process.env.PORT || 3818),'0.0.0.0');
function stop(){game.close();server.close(()=>process.exit(0));}
process.on('SIGINT',stop);
process.on('SIGTERM',stop);
