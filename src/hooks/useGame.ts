import { useCallback, useRef, useState } from 'react';
import type { Action, GameState } from '../types/game';
import { applyAction, createInitialState } from '../engine/gameState';

export const newSeed = () => Math.floor(Math.random() * 2 ** 31);

/**
 * UIとエンジンの唯一の接点。
 * - dispatch(action) でのみ状態が変わる
 * - 実行したアクションは log に記録（将来のオンライン同期・リプレイに使用）
 */
export function useGame() {
  const seedRef = useRef(newSeed());
  const stateRef = useRef<GameState>(createInitialState(seedRef.current));
  const logRef = useRef<Action[]>([]);
  const [, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const dispatch = useCallback((action: Action): boolean => {
    try {
      stateRef.current = applyAction(stateRef.current, action);
      if (action.type === 'REMATCH') {
        seedRef.current = action.seed;
        logRef.current = [{ type: 'START_GAME' }];
      } else {
        logRef.current.push(action);
      }
      setError(null);
      setVersion((v) => v + 1);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    }
  }, []);

  return {
    state: stateRef.current,
    dispatch,
    error,
    clearError: () => setError(null),
    seed: seedRef.current,
    actionLog: logRef.current,
  };
}
