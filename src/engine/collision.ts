import type { BattleState, Coord, GameConfig, MonsterPiece, MoveOutcome, PlayerId } from '../types/game';
import { getMonster } from '../data/monsters';
import { sameCoord, traceRoute } from './movement';

export type BlockReason =
  | 'notYourPiece'
  | 'stunned'
  | 'pathBlocked' // 経路途中に駒・旗
  | 'ownMonster' // 着地点に味方
  | 'ownFlag' // 着地点に自分の旗
  | 'flagProtected'; // 初手の旗取り制限

export type CellOccupant =
  | { kind: 'empty' }
  | { kind: 'monster'; piece: MonsterPiece }
  | { kind: 'flag'; owner: PlayerId };

export function occupantAt(battle: BattleState, pos: Coord): CellOccupant {
  const piece = battle.pieces.find((p) => sameCoord(p.pos, pos));
  if (piece) return { kind: 'monster', piece };
  for (const owner of ['P1', 'P2'] as PlayerId[]) {
    if (sameCoord(battle.flags[owner], pos)) return { kind: 'flag', owner };
  }
  return { kind: 'empty' };
}

export function isFlagProtected(battle: BattleState, config: GameConfig): boolean {
  return config.firstTurnFlagProtection && (battle.turnsTaken.P1 < 1 || battle.turnsTaken.P2 < 1);
}

export interface MoveEvaluation {
  legal: boolean;
  reason?: BlockReason;
  /** 経路（1マスずつ、最後が着地点） */
  route: Coord[];
  /** 経路上で最初に衝突したマス（pathBlocked 時） */
  blockedAt?: Coord;
  outcome?: MoveOutcome;
  /** swap の相手 */
  swapWith?: MonsterPiece;
}

/** 選択したモンスターの移動を評価する（プレビュー・合法判定の両方で使用） */
export function evaluateMove(
  battle: BattleState,
  uid: string,
  config: GameConfig,
  player: PlayerId = battle.current,
): MoveEvaluation {
  const piece = battle.pieces.find((p) => p.uid === uid);
  if (!piece || piece.owner !== player) return { legal: false, reason: 'notYourPiece', route: [] };

  const def = getMonster(piece.defId);
  const route = traceRoute(piece.pos, def.path, piece.owner, config.boardSize);

  if (piece.stunTurns > 0) return { legal: false, reason: 'stunned', route };

  // 経路途中：駒・旗があれば通過不可（飛び越え禁止）
  for (let i = 0; i < route.length - 1; i++) {
    const cell = route[i];
    if (sameCoord(cell, piece.pos)) continue; // 自分の移動元（理論上ループで戻る場合のみ）
    const occ = occupantAt(battle, cell);
    if (occ.kind !== 'empty') return { legal: false, reason: 'pathBlocked', route, blockedAt: cell };
  }

  const landing = route[route.length - 1];
  const occ = occupantAt(battle, landing);
  if (occ.kind === 'empty') return { legal: true, route, outcome: 'move' };
  if (occ.kind === 'monster') {
    if (occ.piece.uid === piece.uid) return { legal: true, route, outcome: 'move' };
    if (occ.piece.owner === player) return { legal: false, reason: 'ownMonster', route, blockedAt: landing };
    return { legal: true, route, outcome: 'swap', swapWith: occ.piece };
  }
  // 旗
  if (occ.owner === player) return { legal: false, reason: 'ownFlag', route, blockedAt: landing };
  if (isFlagProtected(battle, config)) return { legal: false, reason: 'flagProtected', route, blockedAt: landing };
  return { legal: true, route, outcome: 'win' };
}

export function legalMoves(battle: BattleState, player: PlayerId, config: GameConfig): string[] {
  return battle.pieces
    .filter((p) => p.owner === player && evaluateMove(battle, p.uid, config, player).legal)
    .map((p) => p.uid);
}

export function hasLegalMove(battle: BattleState, player: PlayerId, config: GameConfig): boolean {
  return legalMoves(battle, player, config).length > 0;
}

export const BLOCK_REASON_TEXT: Record<BlockReason, string> = {
  notYourPiece: '自分のモンスターではありません',
  stunned: '位置交換されたため、このターンは動けません',
  pathBlocked: '経路の途中に駒または旗があります',
  ownMonster: '着地点に味方モンスターがいます',
  ownFlag: '着地点に自分の旗があります',
  flagProtected: '両者の最初の手番が終わるまで旗は取れません',
};
