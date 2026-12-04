import { useEffect } from 'react';
import type { Action, GameState } from '../types/game';
import { RESULT_REASON_TEXT } from '../engine/victory';
import { newSeed } from '../hooks/useGame';
import { BattlePhase } from './BattlePhase';
import { PlayerTag } from './common';

export function ResultScreen({ state, dispatch, canRematch=true }: { canRematch?:boolean; state: GameState; dispatch: (a: Action) => boolean }) {
  const r = state.result!;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (canRematch && e.key === 'Enter' && !e.repeat) {
        e.preventDefault();
        dispatch({ type: 'REMATCH', seed: newSeed() });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dispatch,canRematch]);
  return (
    <div className="phase phase--result">
      <header className="phase__header result">
        {r.winner ? (
          <h2>
            <PlayerTag player={r.winner} /> の勝利！
          </h2>
        ) : (
          <h2>引き分け</h2>
        )}
        <p className="phase__sub">
          {RESULT_REASON_TEXT[r.reason]}（{state.battle?.turnCount ?? 0}手）
          {r.winner && <>　敗者：<PlayerTag player={r.winner === 'P1' ? 'P2' : 'P1'} /></>}
        </p>
        <button className="btn btn--primary btn--large" disabled={!canRematch} onClick={() => dispatch({ type: 'REMATCH', seed: newSeed() })}>
          {canRematch?'再戦する':'相手の再戦を待っています'}
        </button>
      </header>
      {state.battle && <BattlePhase state={state} dispatch={dispatch} readOnly />}
    </div>
  );
}
