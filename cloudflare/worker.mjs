export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/memoria/ws') {
      return env.ASSETS.fetch(request);
    }
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('WebSocket required', { status: 426 });
    }
    if (!env.MEMORIA_RENDER_ORIGIN) {
      return new Response('対戦サーバーを準備中です。', { status: 503 });
    }
    const target = new URL('/memoria/ws', env.MEMORIA_RENDER_ORIGIN);
    return fetch(new Request(target, request));
  }
};
