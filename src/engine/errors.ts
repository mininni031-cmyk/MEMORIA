import type { PlayerId } from '../types/game';

/** ルール上不正なアクションを示すエラー。UIはこれを捕捉して表示する */
export class GameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GameError';
  }
}

export function otherPlayer(p: PlayerId): PlayerId {
  return p === 'P1' ? 'P2' : 'P1';
}
