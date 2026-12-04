import { useEffect } from 'react';
import type { Action, GameState } from '../types/game';
import { RESULT_REASON_TEXT } from '../engine/victory';
import { newSeed } from '../hooks/useGame';
import { BattlePhase } from './BattlePhase';
import { BoardBanner, Crest, KeyHint, PLAYER_NAME } from './common';

export function ResultScreen({ state, dispatch }: { state: GameState; dispatch: (a: Action) => boolean }) {
  const r = state.result!;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.repeat) {
        e.preventDefault();
        dispatch({ type: 'REMATCH', seed: newSeed() });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dispatch]);

  const loser = r.winner === 'P1' ? 'P2' : 'P1';
  const banner = (
    <BoardBanner tone={r.winner ? (r.winner === 'P1' ? 'p1' : 'p2') : 'neutral'} at="clear">
      {r.winner && <Crest player={r.winner} size={64} />}
      <span className="bb-kicker">{r.winner ? 'VICTORY' : 'DRAW'}</span>
      <h2 className="bb-title">{r.winner ? `${PLAYER_NAME[r.winner]}の勝利` : '引き分け'}</h2>
      <p>
        {RESULT_REASON_TEXT[r.reason]}・{state.battle?.turnCount ?? 0}手
        {r.winner && <>　敗者：{PLAYER_NAME[loser]}</>}
      </p>
      <button className="btn btn--primary btn--large" onClick={() => dispatch({ type: 'REMATCH', seed: newSeed() })}>
        再戦する <KeyHint k="Enter" />
      </button>
    </BoardBanner>
  );
  return state.battle ? <BattlePhase state={state} dispatch={dispatch} readOnly overlay={banner} /> : banner;
}
