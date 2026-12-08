import { useCallback, useEffect, useState } from 'react';
import { Flag } from './components/Flag';
import { TitleScreen, type MenuChoice } from './components/TitleScreen';
import { OnlineLobby, RoomWaiting } from './components/OnlineLobby';
import { HowToPlay } from './components/HowToPlay';
import { ScaledViewport } from './components/ScaledViewport';
import { MatchContext, useMatch, type MatchMode } from './hooks/useMatch';
import { CapturePhase } from './components/CapturePhase';
import { PlacementPhase } from './components/PlacementPhase';
import { BattlePhase } from './components/BattlePhase';
import { ResultScreen } from './components/ResultScreen';
import { BoardBanner, ErrorToast, Hud, KeyHint, Roster, Stage } from './components/common';
import { GAME_CONFIG } from './data/gameConfig';
import { isValidCode, normalizeCode } from './net/protocol';
import type { CpuLevel } from './ai/cpu';

/** ?rec 付きは録画用：画面の端の操作ボタンを出さない */
const REC = new URLSearchParams(window.location.search).has('rec');

type Screen = { kind: 'menu' } | { kind: 'howto' } | { kind: 'lobby' } | { kind: 'match'; mode: MatchMode; id: number };

/** URL の ?room=合言葉 で招待された部屋に直接入る */
function initialScreen(): Screen {
  const params = new URLSearchParams(window.location.search);
  // ?watch=hard-normal で CPU同士の観戦（動画の録画用）
  const watch = params.get('watch');
  if (watch !== null) {
    const [a, b] = watch.split('-');
    const lv = (x?: string): CpuLevel => (x === 'normal' ? 'normal' : 'hard');
    return { kind: 'match', mode: { kind: 'watch', levels: { P1: lv(a), P2: lv(b ?? a) } }, id: 0 };
  }
  const code = normalizeCode(params.get('room') ?? '');
  return isValidCode(code) ? { kind: 'match', mode: { kind: 'online', code }, id: 0 } : { kind: 'menu' };
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const toMenu = useCallback(() => {
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
    setScreen({ kind: 'menu' });
  }, []);

  // オンライン対戦中は URL に合言葉を入れておく（再読み込みしても同じ席に戻れる）
  useEffect(() => {
    if (screen.kind === 'match' && screen.mode.kind === 'online') {
      window.history.replaceState(null, '', `?room=${screen.mode.code}`);
    }
  }, [screen]);

  const choose = useCallback((c: MenuChoice) => {
    if (c.kind === 'online') setScreen({ kind: 'lobby' });
    else if (c.kind === 'howto') setScreen({ kind: 'howto' });
    else if (c.kind === 'watch') setScreen({ kind: 'match', mode: { kind: 'watch', levels: { P1: 'hard', P2: 'hard' } }, id: Date.now() });
    else setScreen({ kind: 'match', mode: c.kind === 'cpu' ? { kind: 'cpu', level: c.level } : { kind: 'local' }, id: Date.now() });
  }, []);

  let content;
  if (screen.kind === 'menu') {
    content = <TitleScreen reveal={GAME_CONFIG.revealSeconds} answer={GAME_CONFIG.answerSeconds} onChoose={choose} />;
  } else if (screen.kind === 'howto') {
    content = <HowToPlay onDone={toMenu} />;
  } else if (screen.kind === 'lobby') {
    content = <OnlineLobby onJoin={(code) => setScreen({ kind: 'match', mode: { kind: 'online', code }, id: Date.now() })} onBack={toMenu} />;
  } else {
    // メニューから選ぶたびに対局をまっさらに作り直す
    content = <Match key={screen.id} mode={screen.mode} onLeave={toMenu} />;
  }

  return (
    <div
      className="app"
      // クリック後にボタンへフォーカスが残ると Enter キーで二重に押されるため外す
      onMouseUp={(e) => (e.target as HTMLElement).closest('button')?.blur()}
    >
      <ScaledViewport>{content}</ScaledViewport>
    </div>
  );
}

function Match({ mode, onLeave }: { mode: MatchMode; onLeave: () => void }) {
  // 観戦（動画用）は最初に遊び方を流してから対局を始める
  const [introDone, setIntroDone] = useState(mode.kind !== 'watch');
  const { state, dispatch, dispatchMany, error, clearError, info } = useMatch(mode, onLeave, introDone);
  const isLocal = mode.kind === 'local';

  // 同じPC：すぐ開始。編成完了画面は Enter で進む
  useEffect(() => {
    if (isLocal && state.phase === 'title') dispatch({ type: 'START_GAME' });
  }, [isLocal, state.phase, dispatch]);
  useEffect(() => {
    if (!isLocal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || state.phase !== 'teamComplete') return;
      e.preventDefault();
      dispatch({ type: 'BEGIN_PLACEMENT' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isLocal, state.phase, dispatch]);

  if (info.online && info.online.stage !== 'playing') {
    return <RoomWaiting info={info.online} onLeave={info.leave} />;
  }

  if (!introDone) return <HowToPlay auto onDone={() => setIntroDone(true)} />;

  let content;
  switch (state.phase) {
    case 'title':
      content = null;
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
              {isLocal ? (
                <button className="btn btn--primary btn--large" onClick={() => dispatch({ type: 'BEGIN_PLACEMENT' })}>
                  布陣へ進む <KeyHint k="Enter" />
                </button>
              ) : (
                <span className="bb-note">まもなく布陣</span>
              )}
            </BoardBanner>
          </div>
        </Stage>
      );
      break;
    case 'placement':
      content = <PlacementPhase state={state} dispatch={dispatch} dispatchMany={dispatchMany} />;
      break;
    case 'battle':
      content = <BattlePhase state={state} dispatch={dispatch} />;
      break;
    case 'result':
      content = <ResultScreen state={state} dispatch={dispatch} />;
      break;
  }

  const o = info.online;
  return (
    <MatchContext.Provider value={info}>
      <div className="match" data-phase={state.phase}>
        {content}
        {!REC && (
          <button className="match__quit" onClick={info.leave} title="メニューへ戻る">
            メニュー
          </button>
        )}
        {o && (!o.peerOnline || o.status !== 'open') && state.phase !== 'result' && (
          <div className="netbar" role="status">
            {o.status !== 'open' ? 'サーバーに再接続しています…' : '相手の接続が切れました。戻るのを待っています…'}
          </div>
        )}
        {info.commentary && info.commentary.text && (state.phase === 'capture' || state.phase === 'placement' || state.phase === 'battle') && (
          <div key={info.commentary.key} className={`commentary commentary--${info.commentary.player.toLowerCase()} ${info.commentary.importance === 'key' ? 'is-key' : ''}`} role="status">
            <span className="commentary__who">{info.commentary.player === 'P1' ? '青の陣' : '紅の陣'}</span>
            <span className="commentary__text">{info.commentary.text}</span>
          </div>
        )}
        <ErrorToast message={error} onClose={clearError} />
      </div>
    </MatchContext.Provider>
  );
}
