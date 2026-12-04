import type { BattleState, GameConfig, GameResult } from '../types/game';
import { hasLegalMove } from './collision';
import { coordKey } from './movement';
import { otherPlayer } from './errors';

/** 同一局面判定用のキー（駒位置・行動制限・旗・手番） */
export function positionKey(battle: BattleState): string {
  const pieces = battle.pieces
    .map((p) => `${p.uid}@${coordKey(p.pos)}${p.stunTurns > 0 ? `s${p.stunTurns}` : ''}${p.ridingOn ? `r${p.ridingOn}` : ''}`)
    .sort()
    .join('|');
  return `${pieces}#F${coordKey(battle.flags.P1)}/${coordKey(battle.flags.P2)}#${battle.current}`;
}

/**
 * 手番交代後の引き分け判定。
 * - 同じ局面と手番が repetitionLimit 回発生
 * - 合計手数が maxBattleTurns に到達
 * - 両プレイヤーとも合法手なし（行動制限中の駒が無い＝今後も変化しない状態で判定）
 */
export function checkDraw(battle: BattleState, config: GameConfig): GameResult | null {
  if ((battle.history[positionKey(battle)] ?? 0) >= config.repetitionLimit) {
    return { winner: null, reason: 'repetition' };
  }
  if (battle.turnCount >= config.maxBattleTurns) return { winner: null, reason: 'maxTurns' };
  if (isDeadlocked(battle, config)) return { winner: null, reason: 'noMoves' };
  return null;
}

/** 両者とも合法手が存在しない（行動制限による一時的な手詰まりは除く） */
export function isDeadlocked(battle: BattleState, config: GameConfig): boolean {
  if (battle.pieces.some((p) => p.stunTurns > 0)) return false;
  return (
    !hasLegalMove(battle, battle.current, config) && !hasLegalMove(battle, otherPlayer(battle.current), config)
  );
}

export const RESULT_REASON_TEXT: Record<GameResult['reason'], string> = {
  flag: '旗を奪取',
  repetition: '同一局面が3回発生',
  maxTurns: '最大手数に到達',
  noMoves: '両者とも合法手なし',
};
