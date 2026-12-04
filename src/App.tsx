import { Flag } from './components/Flag';
import { TitleScreen } from './components/TitleScreen';
import { ScaledViewport } from './components/ScaledViewport';
import { useEffect } from 'react';
import { useGame } from './hooks/useGame';
import { CapturePhase } from './components/CapturePhase';
import { PlacementPhase } from './components/PlacementPhase';
import { BattlePhase } from './components/BattlePhase';
import { ResultScreen } from './components/ResultScreen';
import { BoardBanner, ErrorToast, Hud, KeyHint, Roster, Stage } from './components/common';

export default function App() {
  const { state, dispatch, error, clearError } = useGame();

  // タイトル・編成完了画面は Enter で進む（PC向け）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat) return;
      if (state.phase === 'title' || state.phase === 'teamComplete') e.preventDefault();
      if (state.phase === 'title') dispatch({ type: 'START_GAME' });
      else if (state.phase === 'teamComplete') dispatch({ type: 'BEGIN_PLACEMENT' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state.phase, dispatch]);

  let content;
  switch (state.phase) {
    case 'title':
      content = (
        <TitleScreen reveal={state.config.revealSeconds} answer={state.config.answerSeconds}
          start={() => dispatch({ type: 'START_GAME' })} />
      );
      break;
    case 'capture':
      content = <CapturePhase state={state} dispatch={dispatch} />;
      break;
    case 'teamComplete':
      content = (
        <Stage
          phase="team"
          hud={<Hud teams={state.teams} title={<>MUSTER<span className="hud__title-ja">編成完了</span></>} sub="両軍に5体の魔獣がそろった" />}
          left={<Roster player="P1" entries={state.teams.P1.map((defId) => ({ defId }))} />}
          right={<Roster player="P2" entries={state.teams.P2.map((defId) => ({ defId }))} />}
        >
          <div className="board-frame board-frame--empty">
            <BoardBanner>
              <div className="crossed-flags">
                <Flag owner="P1" />
                <Flag owner="P2" />
              </div>
              <span className="bb-kicker">NEXT · FORMATION</span>
              <h2 className="bb-title">旗と魔獣を布陣せよ</h2>
              <p>先に青の陣、続いて紅の陣が自陣に駒を置く。</p>
              <button className="btn btn--primary btn--large" onClick={() => dispatch({ type: 'BEGIN_PLACEMENT' })}>
                布陣へ進む <KeyHint k="Enter" />
              </button>
            </BoardBanner>
          </div>
        </Stage>
      );
      break;
    case 'placement':
      content = <PlacementPhase state={state} dispatch={dispatch} />;
      break;
    case 'battle':
      content = <BattlePhase state={state} dispatch={dispatch} />;
      break;
    case 'result':
      content = <ResultScreen state={state} dispatch={dispatch} />;
      break;
  }

  return (
    <div
      className="app"
      data-phase={state.phase}
      // クリック後にボタンへフォーカスが残ると Enter キーで二重に押されるため外す
      onMouseUp={(e) => (e.target as HTMLElement).closest('button')?.blur()}
    >
      <ScaledViewport>
        {content}
        <ErrorToast message={error} onClose={clearError} />
      </ScaledViewport>
    </div>
  );
}
