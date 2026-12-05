import type { Action, PlayerId } from '../types/game';

/** オンライン対戦の通信メッセージ（クライアント ⇔ サーバー共通） */

export type ClientMsg =
  | { t: 'hello'; token?: string; roadRules?: boolean; roadDefeat?: boolean }
  /** at = 送信側が知っている確定済みアクション数（古い操作の二重送信を弾く） */
  | { t: 'action'; at: number; actions: Action[] }
  | { t: 'rematch' }
  | { t: 'ping' };

export type ServerMsg =
  | { t: 'waiting'; code: string; you: PlayerId; token: string }
  /** 対局開始・再接続：シードとこれまでの全アクション */
  | { t: 'sync'; seed: number; roadRules?: boolean; roadDefeat?: boolean; you: PlayerId; token: string; actions: Action[]; peerOnline: boolean }
  | { t: 'action'; at: number; actions: Action[] }
  | { t: 'reject'; reason: string }
  | { t: 'peer'; online: boolean }
  | { t: 'rematch'; ready: PlayerId[] }
  | { t: 'full' }
  | { t: 'matched'; code: string }
  | { t: 'pong' };

/** 合言葉に使う文字（読み間違えやすい 0/O・1/I/L は除く） */
export const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;

export function makeRoomCode(rand: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)];
  return s;
}

export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

export const isValidCode = (c: string) => c.length === CODE_LENGTH && [...c].every((ch) => CODE_CHARS.includes(ch));

/** プレイヤーを問わず送れるアクション（どちらが送っても同じ結果になる進行操作） */
export const SHARED_ACTIONS: ReadonlySet<Action['type']> = new Set([
  'START_GAME',
  'END_REVEAL',
  'ACK_CAPTURE_RESULT',
  'BEGIN_PLACEMENT',
  'START_BATTLE',
  'CAPTURE_TIMEOUT',
]);

/** オンラインでの演出・待ち時間（秒）。両端末で同じ値を使う */
export const ONLINE_TIMING = {
  /** 記憶フェーズ開始前の「まもなく」表示 */
  revealLeadSeconds: 3,
  /** 相手の時間切れを代わりに申告するまでの猶予 */
  timeoutGraceSeconds: 3,
};
