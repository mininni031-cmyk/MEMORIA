/**
 * MEMORIA オンライン対戦サーバー（Cloudflare Workers + Durable Objects）
 *
 * - /api/match        : ランダムマッチの待合所（Lobby, 全体で1つ）
 * - /api/room/<合言葉> : 対局部屋（Room, 合言葉ごとに1つ）
 * それ以外は静的アセット（ゲーム本体）を返す。
 *
 * 部屋はゲームエンジンをそのまま動かし、届いた操作を検証してから両者に配る（サーバーが正）。
 */
import { DurableObject } from 'cloudflare:workers';
import type { Action, GameState, PlayerId } from '../src/types/game';
import { GAME_CONFIG } from '../src/data/gameConfig';
import { applyAction, createInitialState } from '../src/engine/gameState';
import { makeRoomCode, isValidCode, normalizeCode, ONLINE_TIMING, SHARED_ACTIONS, type ClientMsg, type ServerMsg } from '../src/net/protocol';

export interface Env {
  ASSETS: Fetcher;
  ROOM: DurableObjectNamespace<Room>;
  LOBBY: DurableObjectNamespace<Lobby>;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/api/match') {
      return env.LOBBY.get(env.LOBBY.idFromName('lobby')).fetch(req);
    }
    const m = url.pathname.match(/^\/api\/room\/([^/]+)$/);
    if (m) {
      const code = normalizeCode(decodeURIComponent(m[1]));
      if (!isValidCode(code)) return new Response('bad code', { status: 400 });
      return env.ROOM.get(env.ROOM.idFromName(code)).fetch(new Request(`${url.origin}/room/${code}`, req));
    }
    if (url.pathname === '/api/health') return new Response('ok');
    return env.ASSETS.fetch(req);
  },
};

const send = (ws: WebSocket, msg: ServerMsg) => {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    /* 切断済み */
  }
};

function upgrade(req: Request): [WebSocket, Response] | Response {
  if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
  const pair = new WebSocketPair();
  return [pair[1], new Response(null, { status: 101, webSocket: pair[0] })];
}

/* ======================= ランダムマッチ ======================= */

export class Lobby extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    const r = upgrade(req);
    if (r instanceof Response) return r;
    const [ws, res] = r;
    const waiting = this.ctx.getWebSockets('waiting');
    if (waiting.length > 0) {
      const code = makeRoomCode();
      for (const w of waiting) {
        send(w, { t: 'matched', code });
        w.close(1000, 'matched');
      }
      this.ctx.acceptWebSocket(ws, ['matched']);
      send(ws, { t: 'matched', code });
      ws.close(1000, 'matched');
    } else {
      this.ctx.acceptWebSocket(ws, ['waiting']);
    }
    return res;
  }
  async webSocketMessage(ws: WebSocket, msg: string | ArrayBuffer) {
    if (typeof msg === 'string' && msg.includes('"ping"')) send(ws, { t: 'pong' });
  }
  async webSocketClose(ws: WebSocket) {
    try {
      ws.close();
    } catch {
      /* noop */
    }
  }
}

/* ======================= 対局部屋 ======================= */

interface RoomData {
  code: string;
  tokens: Partial<Record<PlayerId, string>>;
  seed: number | null;
  roadRules?: boolean;
  roadDefeat?: boolean;
  actions: Action[];
  rematch: PlayerId[];
  lastAt: number;
}

const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const newToken = () => crypto.randomUUID();
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;

export class Room extends DurableObject<Env> {
  private data: RoomData | null = null;
  private state: GameState | null = null;

  private async load(code: string): Promise<RoomData> {
    if (this.data) return this.data;
    const saved = await this.ctx.storage.get<RoomData>('room');
    this.data = saved ?? { code, tokens: {}, seed: null, actions: [], rematch: [], lastAt: Date.now() };
    this.state = null;
    return this.data;
  }

  private game(): GameState | null {
    const d = this.data!;
    if (d.seed === null) return null;
    if (!this.state) this.state = d.actions.reduce(applyAction, createInitialState(d.seed, { ...GAME_CONFIG, roadRules: d.roadRules === true, roadDefeat: d.roadDefeat === true }));
    return this.state;
  }

  private async save() {
    await this.ctx.storage.put('room', this.data!);
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
    this.data = null;
    this.state = null;
  }

  private sockets() {
    return this.ctx.getWebSockets();
  }

  private broadcast(msg: ServerMsg) {
    for (const ws of this.sockets()) if (ws.deserializeAttachment()) send(ws, msg);
  }

  async fetch(req: Request): Promise<Response> {
    const code = new URL(req.url).pathname.split('/').pop()!;
    await this.load(code);
    const r = upgrade(req);
    if (r instanceof Response) return r;
    const [ws, res] = r;
    // 座席は hello を受けてから決める
    this.ctx.acceptWebSocket(ws);
    return res;
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string') return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const d = this.data ?? (await this.load(''));
    const seat = ws.deserializeAttachment() as { player: PlayerId } | null;

    if (msg.t === 'ping') return send(ws, { t: 'pong' });

    if (msg.t === 'hello') {
      if (seat) return;
      if ((d.roadRules && msg.roadRules !== true) || (d.roadDefeat && msg.roadDefeat !== true)) {
        send(ws, { t: 'reject', reason: 'ページを再読み込みしてから入室してください。' });
        send(ws, { t: 'full' });
        ws.close(1000, 'version mismatch');
        return;
      }
      let player: PlayerId | null = null;
      for (const p of ['P1', 'P2'] as PlayerId[]) if (msg.token && d.tokens[p] === msg.token) player = p;
      if (!player) {
        const free = (['P1', 'P2'] as PlayerId[]).find((p) => !d.tokens[p]);
        if (!free) {
          send(ws, { t: 'full' });
          ws.close(1000, 'full');
          return;
        }
        player = free;
        d.tokens[player] = newToken();
      }
      // 同じ座席の古い接続は閉じる
      for (const old of this.seated()) {
        if (old !== ws && (old.deserializeAttachment() as { player: PlayerId }).player === player) {
          old.serializeAttachment(null);
          try {
            old.close(1000, 'replaced');
          } catch {
            /* noop */
          }
        }
      }
      // タグは acceptWebSocket 時にしか付けられないため、座席は attachment で管理
      ws.serializeAttachment({ player, roadRules: msg.roadRules === true, roadDefeat: msg.roadDefeat === true });
      const other: PlayerId = player === 'P1' ? 'P2' : 'P1';
      const starting = !!d.tokens.P1 && !!d.tokens.P2 && d.seed === null;
      if (starting) {
        d.seed = newSeed();
        const seats = this.seated().map(connection =>
          connection.deserializeAttachment() as { player: PlayerId; roadRules?: boolean; roadDefeat?: boolean } | null);
        d.roadRules = ['P1', 'P2'].every(p => seats.some(seat => seat?.player === p && seat.roadRules === true));
        d.roadDefeat = d.roadRules && ['P1', 'P2'].every(p => seats.some(seat => seat?.player === p && seat.roadDefeat === true));
        d.actions = [];
        d.lastAt = Date.now();
        this.state = null;
      }
      await this.save();
      if (d.seed === null) {
        send(ws, { t: 'waiting', code: d.code, you: player, token: d.tokens[player]! });
        return;
      }
      const syncFor = (p: PlayerId): ServerMsg => ({
        t: 'sync',
        seed: d.seed!,
        roadRules: d.roadRules === true,
        roadDefeat: d.roadDefeat === true,
        you: p,
        token: d.tokens[p]!,
        actions: d.actions,
        peerOnline: this.seatedOnline(p === 'P1' ? 'P2' : 'P1'),
      });
      send(ws, syncFor(player));
      for (const s of this.seated()) {
        if (s === ws) continue;
        // 対局開始なら相手にも初期状態を、再接続なら「相手が戻った」だけを伝える
        send(s, starting ? syncFor(other) : { t: 'peer', online: true });
      }
      return;
    }

    if (!seat) return;
    const player = seat.player;

    if (msg.t === 'rematch') {
      const g = this.game();
      if (!g || g.phase !== 'result') return;
      if (!d.rematch.includes(player)) d.rematch.push(player);
      if (d.rematch.length === 2) {
        const action: Action = { type: 'REMATCH', seed: newSeed() };
        d.rematch = [];
        this.apply([action]);
        await this.save();
        this.broadcast({ t: 'action', at: d.actions.length - 1, actions: [action] });
      } else {
        await this.save();
        this.broadcast({ t: 'rematch', ready: d.rematch });
      }
      return;
    }

    if (msg.t === 'action') {
      const g = this.game();
      if (!g) return;
      // 古い状態を前提にした操作（相手が先に同じ進行操作を送った等）は黙って捨てる
      if (msg.at !== d.actions.length) return;
      for (const a of msg.actions) {
        const err = this.permission(a, player, g);
        if (err) return send(ws, { t: 'reject', reason: err });
      }
      const at = d.actions.length;
      try {
        this.apply(msg.actions);
      } catch (e) {
        this.state = null; // 途中まで適用した分を捨てて作り直す
        d.actions = d.actions.slice(0, at);
        return send(ws, { t: 'reject', reason: e instanceof Error ? e.message : String(e) });
      }
      await this.save();
      this.broadcast({ t: 'action', at, actions: msg.actions });
    }
  }

  /** 操作の権限・タイミングを検証。問題なければ null */
  private permission(a: Action, player: PlayerId, g: GameState): string | null {
    if (a.type === 'REMATCH') return '再戦はボタンから';
    if ('player' in a && a.player !== player && !SHARED_ACTIONS.has(a.type)) return 'あなたの操作ではありません';
    if (!('player' in a) && !SHARED_ACTIONS.has(a.type)) return '送れない操作です';
    const elapsed = Date.now() - this.data!.lastAt;
    const cfg = g.config;
    if (a.type === 'END_REVEAL' && elapsed < (ONLINE_TIMING.revealLeadSeconds + cfg.revealSeconds) * 1000 - 1500) return 'まだ記憶の時間です';
    if (a.type === 'CAPTURE_TIMEOUT') {
      const grace = a.player === player ? 0 : ONLINE_TIMING.timeoutGraceSeconds;
      if (elapsed < (cfg.answerSeconds + grace) * 1000 - 1500) return 'まだ時間があります';
    }
    return null;
  }

  private apply(actions: Action[]) {
    const d = this.data!;
    let g = this.game()!;
    for (const a of actions) {
      g = applyAction(g, a);
      d.actions.push(a);
    }
    this.state = g;
    d.lastAt = Date.now();
  }

  private seated() {
    return this.sockets().filter((s) => s.deserializeAttachment());
  }

  private seatedOnline(p: PlayerId) {
    return this.seated().some((s) => (s.deserializeAttachment() as { player: PlayerId }).player === p);
  }

  async webSocketClose(ws: WebSocket) {
    const seat = ws.deserializeAttachment() as { player: PlayerId } | null;
    ws.serializeAttachment(null);
    try {
      ws.close();
    } catch {
      /* noop */
    }
    if (seat && !this.seatedOnline(seat.player)) this.broadcast({ t: 'peer', online: false });
  }

  async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws);
  }
}
