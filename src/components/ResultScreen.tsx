import { useEffect } from 'react';
import type { Action, GameState } from '../types/game';
import { RESULT_REASON_TEXT } from '../engine/victory';
import { useMatchInfo } from '../hooks/useMatch';
import { BattlePhase } from './BattlePhase';
import { BoardBanner, Crest, KeyHint, PLAYER_NAME } from './common';

export function ResultScreen({ state, dispatch }: { state: GameState; dispatch: (a: Action) => boolean }) {
  const r = state.result!;
  const match = useMatchInfo();
  const online = match.mode.kind === 'online';
  const iAsked = online && match.rematchReady.includes(match.controls[0]);
  const peerAsked = online && match.rematchReady.some((p) => p !== match.controls[0]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.repeat) {
        e.preventDefault();
        match.rematch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [match]);

  const solo = match.mode.kind === 'cpu' || match.mode.kind === 'online';
  const meWon = solo && r.winner === match.controls[0];
  const title = !r.winner ? '引き分け' : solo ? (meWon ? 'あなたの勝利' : 'あなたの敗北') : `${PLAYER_NAME[r.winner]}の勝利`;

  const banner = (
    <BoardBanner tone={r.winner ? (r.winner === 'P1' ? 'p1' : 'p2') : 'neutral'} at="clear">
      {r.winner && <Crest player={r.winner} size={64} />}
      <span className="bb-kicker">{!r.winner ? 'DRAW' : solo && !meWon ? 'DEFEAT' : 'VICTORY'}</span>
      <h2 className="bb-title">{title}</h2>
      <p>
        {RESULT_REASON_TEXT[r.reason]}・{state.battle?.turnCount ?? 0}手
      </p>
      <div className="bb-actions">
        <button className="btn btn--primary btn--large" onClick={match.rematch} disabled={iAsked}>
          {iAsked ? '相手を待っています…' : peerAsked ? '再戦を受ける' : '再戦する'} {!iAsked && <KeyHint k="Enter" />}
        </button>
        <button className="btn" onClick={match.leave}>
          メニューへ
        </button>
      </div>
      {peerAsked && !iAsked && <p className="bb-note">相手が再戦を希望しています</p>}
    </BoardBanner>
  );
  return state.battle ? <BattlePhase state={state} dispatch={dispatch} readOnly overlay={banner} /> : banner;
}
