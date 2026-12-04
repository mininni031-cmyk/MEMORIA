import type { Coord, GameConfig, GameState, PlayerId } from '../types/game';
import { GAME_CONFIG } from '../data/gameConfig';
import { createInitialState } from '../engine/gameState';
import { positionKey } from '../engine/victory';

export interface PieceSpec {
  owner: PlayerId;
  defId: string;
  pos: Coord;
  stunTurns?: number;
}

/** 任意の盤面でバトル状態を直接作る（テスト用） */
export function battleState(opts: {
  pieces: PieceSpec[];
  flags?: Record<PlayerId, Coord>;
  current?: PlayerId;
  turnsTaken?: Record<PlayerId, number>;
  turnCount?: number;
  config?: Partial<GameConfig>;
}): GameState {
  const config = { ...GAME_CONFIG, ...opts.config };
  const base = createInitialState(1, config);
  const battle = {
    pieces: opts.pieces.map((p) => ({
      uid: `${p.owner}:${p.defId}`,
      defId: p.defId,
      owner: p.owner,
      pos: p.pos,
      stunTurns: p.stunTurns ?? 0,
    })),
    flags: opts.flags ?? { P1: { x: 0, y: 8 }, P2: { x: 8, y: 0 } },
    current: opts.current ?? 'P1',
    turnCount: opts.turnCount ?? 10,
    turnsTaken: opts.turnsTaken ?? { P1: 5, P2: 5 },
    history: {} as Record<string, number>,
    lastMove: null,
  };
  battle.history[positionKey(battle)] = 1;
  return { ...base, phase: 'battle', battle };
}

export function pos(state: GameState, uid: string): Coord {
  return state.battle!.pieces.find((p) => p.uid === uid)!.pos;
}
