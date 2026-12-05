import type { Action } from '../types/game';
import type { ClientMsg, ServerMsg } from './protocol';

export type ConnStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

function wsUrl(path: string) {
  const { protocol, host } = window.location;
  return `${protocol === 'https:' ? 'wss' : 'ws'}://${host}${path}`;
}

const tokenKey = (code: string) => `memoria:token:${code}`;

/**
 * 対局部屋への接続。切れたら自動で再接続し、座席トークンで同じ席に戻る。
 */
export class RoomConnection {
  private ws: WebSocket | null = null;
  private closedByUser = false;
  private retry = 0;
  private pingTimer: number | null = null;

  constructor(
    readonly code: string,
    private onMessage: (m: ServerMsg) => void,
    private onStatus: (s: ConnStatus) => void,
  ) {
    this.open();
  }

  private open() {
    this.onStatus(this.retry === 0 ? 'connecting' : 'reconnecting');
    const ws = new WebSocket(wsUrl(`/api/room/${this.code}`));
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.onStatus('open');
      this.send({ t: 'hello', roadRules: true, roadDefeat: true, token: sessionStorage.getItem(tokenKey(this.code)) ?? undefined });
      this.pingTimer = window.setInterval(() => this.send({ t: 'ping' }), 25000);
    };
    ws.onmessage = (e) => {
      let m: ServerMsg;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m.t === 'waiting' || m.t === 'sync') sessionStorage.setItem(tokenKey(this.code), m.token);
      if (m.t === 'full') this.closedByUser = true;
      this.onMessage(m);
    };
    ws.onclose = () => {
      if (this.pingTimer) window.clearInterval(this.pingTimer);
      this.pingTimer = null;
      if (this.closedByUser) {
        this.onStatus('closed');
        return;
      }
      this.retry++;
      this.onStatus('reconnecting');
      window.setTimeout(() => this.open(), Math.min(5000, 500 * 2 ** Math.min(this.retry, 4)));
    };
  }

  send(m: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  sendActions(at: number, actions: Action[]) {
    this.send({ t: 'action', at, actions });
  }

  close() {
    this.closedByUser = true;
    this.ws?.close();
  }
}

/** ランダムマッチ：相手が見つかったら合言葉が届く */
export function findMatch(onMatched: (code: string) => void, onError: () => void): () => void {
  let done = false;
  const ws = new WebSocket(wsUrl('/api/match'));
  const ping = window.setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ t: 'ping' })), 25000);
  ws.onmessage = (e) => {
    try {
      const m = JSON.parse(e.data) as ServerMsg;
      if (m.t === 'matched') {
        done = true;
        onMatched(m.code);
      }
    } catch {
      /* noop */
    }
  };
  ws.onclose = () => {
    window.clearInterval(ping);
    if (!done) onError();
  };
  return () => {
    done = true;
    window.clearInterval(ping);
    ws.close();
  };
}
