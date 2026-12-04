import { Flag } from './components/Flag';
import { Brand, TitleScreen } from './components/TitleScreen';
import { OnlineGame } from './components/OnlineGame';
import { useEffect, useState } from 'react';
import { useGame } from './hooks/useGame';
import { CapturePhase } from './components/CapturePhase';
import { PlacementPhase } from './components/PlacementPhase';
import { BattlePhase } from './components/BattlePhase';
import { ResultScreen } from './components/ResultScreen';
import { ErrorToast, TeamPanel } from './components/common';

export default function App() {
  const [online,setOnline]=useState(()=>new URLSearchParams(location.search).has('room') || !!sessionStorage.getItem('memoria.online.seat'));
  return online ? <OnlineGame exit={()=>setOnline(false)}/> : <LocalGame openOnline={()=>setOnline(true)}/>;
}

function LocalGame({openOnline}:{openOnline:()=>void}) {
  const { state, dispatch, error, clearError } = useGame();

  // タイトル・編成完了画面は Enter で進む（PC向け）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || (e.target instanceof HTMLElement && e.target.closest('button'))) return;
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
          online={openOnline} start={() => dispatch({ type: 'START_GAME' })} />
      );
      break;
    case 'capture':
      content = <CapturePhase state={state} dispatch={dispatch} />;
      break;
    case 'teamComplete':
      content = (
        <div className="phase phase--team">
          <header className="phase__header">
            <h2>チーム編成完了</h2>
            <p className="phase__sub">次は旗とモンスターの初期配置です。</p>
          </header>
          <div className="phase__body">
            <TeamPanel player="P1" team={state.teams.P1} />
            <div className="team-summary panel center">
              <div className="crossed-flags"><Flag owner="P1" /><Flag owner="P2" /></div>
              <h3>旗と魔獣を配置</h3>
              <p>先にP1、続いてP2が自陣に駒を置きます。</p>
              <button className="btn btn--primary btn--large" onClick={() => dispatch({ type: 'BEGIN_PLACEMENT' })}>
                配置へ進む <kbd>Enter</kbd>
              </button>
            </div>
            <TeamPanel player="P2" team={state.teams.P2} />
          </div>
        </div>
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
      <header className="mast"><Brand /><span>ローカル対戦 <b>2 PLAYERS</b></span></header>
      {content}
      <ErrorToast message={error} onClose={clearError} />
    </div>
  );
}
