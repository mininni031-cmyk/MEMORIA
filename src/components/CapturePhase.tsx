import { useEffect, useState } from 'react';
import type { Action, Dir, GameState } from '../types/game';
import { getMonster } from '../data/monsters';
import { UI_TIMING } from '../data/gameConfig';
import { canAppend, describePattern } from '../engine/patterns';
import { sameCoord } from '../engine/movement';
import { Board } from './Board';
import { Monster } from './Monster';
import { MovementCard } from './MovementCard';
import { PlayerTag, TeamPanel, TimerBar, useCountdown } from './common';

interface Props {
  online?: boolean;
  deadline?: number|null;
  state: GameState;
  dispatch: (a: Action) => boolean;
}

const DIR_BUTTONS: { dir: Dir; label: string; arrow: string }[] = [
  { dir: 'U', label: '前', arrow: '↑' },
  { dir: 'L', label: '左', arrow: '←' },
  { dir: 'R', label: '右', arrow: '→' },
  { dir: 'D', label: '後', arrow: '↓' },
];

export function CapturePhase({ state, dispatch, online=false, deadline }: Props) {
  const cap = state.capture!;
  const cfg = state.config;
  const [localReveal, setRevealStarted] = useState(false);
  const revealStarted=online || localReveal;
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{if(!online || !deadline)return;setNow(Date.now());const t=setInterval(()=>setNow(Date.now()),100);return()=>clearInterval(t);},[online,deadline]);
  const left=deadline ? Math.max(0,(deadline-now)/1000) : 0;
  const [input, setInput] = useState('');
  const [animStep, setAnimStep] = useState(0);

  // ランクが変わったら準備画面に戻す
  useEffect(() => setRevealStarted(false), [cap.rank, state.matchNumber]);
  // 回答者・対象が変わったら入力をリセット
  const attemptKey = `${cap.rank}-${cap.target}-${cap.currentPlayer}-${cap.failuresOnTarget}-${cap.stage}`;
  useEffect(() => setInput(''), [attemptKey]);

  const revealLeft = useCountdown(cfg.revealSeconds, !online && cap.stage === 'reveal' && revealStarted, () =>
    dispatch({ type: 'END_REVEAL' }),
  cap.rank);
  const answerLeft = useCountdown(cfg.answerSeconds, !online && cap.stage === 'answer', () =>
    dispatch({ type: 'CAPTURE_TIMEOUT', player: cap.currentPlayer }),
  attemptKey);

  // 不正解時：正しい経路を1マスずつアニメーション
  const result = cap.stage === 'feedback' ? cap.lastResult : null;
  const needsAnim = !!result && result.kind !== 'correct';
  const targetLen = result ? getMonster(result.defId).path.length : 0;
  useEffect(() => {
    if (!needsAnim) return;
    setAnimStep(0);
    let step = 0;
    const id = window.setInterval(() => {
      step++;
      setAnimStep(step);
      if (step >= targetLen) window.clearInterval(id);
    }, UI_TIMING.answerStepMs);
    return () => window.clearInterval(id);
  }, [needsAnim, targetLen, result]);
  const animDone = !needsAnim || animStep >= targetLen;

  const slotIndexAt = (x: number, y: number) => cfg.captureSlots.findIndex((c) => sameCoord(c, { x, y }));
  const ownerOf = (id: string) => (cap.capturedBy.P1 === id ? 'P1' : cap.capturedBy.P2 === id ? 'P2' : null);

  const renderCell = (x: number, y: number) => {
    const i = slotIndexAt(x, y);
    return i < 0 ? null : renderSlot(i);
  };

  // 中央2×2の拡大表示（盤面と同じ並びで大きく表示）
  const slotXs = [...new Set(cfg.captureSlots.map((c) => c.x))].sort((a, b) => a - b);
  const slotYs = [...new Set(cfg.captureSlots.map((c) => c.y))].sort((a, b) => a - b);

  function renderSlot(i: number) {
    const id = cap.candidates[i];
    const owner = ownerOf(id);
    if (cap.stage === 'reveal') {
      return revealStarted ? <Monster defId={id} owner={null} showCard variant="large" /> : <Monster defId={id} owner={null} faceDown />;
    }
    if (owner) return <Monster defId={id} owner={owner} showCard variant="large" />;
    if (result && result.defId === id && result.kind !== 'correct') return <Monster defId={id} owner={null} />;
    return <Monster defId={id} owner={null} faceDown selected={cap.target === id} />;
  }

  const press = (d: Dir) => canAppend(input, d, cap.rank) && setInput(input + d);

  // PC向けキーボード操作
  // 記憶前: Enter/Space=記憶スタート / 回答中: 矢印キー・WASD=方向, Backspace=1つ戻す, Enter=回答 / 結果: Enter=次へ
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key;
      if (cap.stage === 'reveal' && !revealStarted && (k === 'Enter' || k === ' ')) {
        e.preventDefault();
        setRevealStarted(true);
      } else if (cap.stage === 'answer') {
        const map: Record<string, Dir> = { ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R', w: 'U', s: 'D', a: 'L', d: 'R', W: 'U', S: 'D', A: 'L', D: 'R' };
        if (map[k]) {
          e.preventDefault();
          setInput((cur) => (canAppend(cur, map[k], cap.rank) ? cur + map[k] : cur));
        } else if (k === 'Backspace') {
          e.preventDefault();
          setInput((cur) => cur.slice(0, -1));
        } else if (k === 'Enter' && input.length === cap.rank) {
          e.preventDefault();
          dispatch({ type: 'SUBMIT_ANSWER', player: cap.currentPlayer, answer: input });
        }
      } else if (cap.stage === 'feedback' && animDone && (k === 'Enter' || k === ' ')) {
        e.preventDefault();
        dispatch({ type: 'ACK_CAPTURE_RESULT' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cap.stage, cap.rank, cap.currentPlayer, revealStarted, input, animDone, dispatch]);

  return (
    <div className="phase phase--capture">
      <header className="phase__header">
        <h2>ランク{cap.rank} 記憶・捕獲フェーズ</h2>
        <p className="phase__sub">ランク{cap.rank}＝必ず{cap.rank}マス移動。先攻：<PlayerTag player={cap.starter} /></p>
      </header>

      <div className="phase__body pc-3col">
        <aside className="side side--left">
          <TeamPanel player="P1" team={state.teams.P1} />
        </aside>
        <div className="phase__center">
          <Board
            size={cfg.boardSize}
            renderCell={renderCell}
            cellClass={(x, y) => (slotIndexAt(x, y) >= 0 ? 'is-slot' : '')}
          />
        </div>
        <aside className="side side--right">

          <h3 className="zoom-title">中央4マスの拡大</h3>
          <div
            className="slot-zoom"
            style={{ gridTemplateColumns: `repeat(${slotXs.length}, 1fr)` }}
            aria-label="中央マスの拡大表示"
          >
            {slotYs.flatMap((y) =>
              slotXs.map((x) => {
                const i = slotIndexAt(x, y);
                return (
                  <div key={`${x},${y}`} className="slot-zoom__cell">
                    {i >= 0 && renderSlot(i)}
                  </div>
                );
              }),
            )}
          </div>

          <div className="panel">
            {cap.stage === 'reveal' && !revealStarted && (
              <>
                <p>4体のモンスターと移動パターンを{cfg.revealSeconds}秒間公開します。カードは「上＝前」です。</p>
                <button className="btn btn--primary" onClick={() => setRevealStarted(true)}>記憶スタート <kbd>Enter</kbd></button>
              </>
            )}
            {cap.stage === 'reveal' && revealStarted && (
              <>
                <p>覚えてください！</p>
                <TimerBar left={online?left:revealLeft} total={cfg.revealSeconds} />
              </>
            )}

            {cap.stage === 'answer' && (
              <>
                <p>
                  <PlayerTag player={cap.currentPlayer} /> の回答：光っている伏せモンスターの移動パターンは？
                  {cap.failuresOnTarget > 0 && <span className="muted">（この対象への失敗 {cap.failuresOnTarget}/{cfg.maxCaptureFailures}）</span>}
                </p>
                <TimerBar left={online?left:answerLeft} total={cfg.answerSeconds} />
                <p className="muted">キーボード：矢印キー／WASDで方向入力</p>
                <div className="answer">
                  <div className="answer__preview">
                    <MovementCard screenPath={input} size={88} />
                    <span>{input ? describePattern(input) : '—'}（{input.length}/{cap.rank}）</span>
                  </div>
                  <div className="dpad">
                    {DIR_BUTTONS.map((b) => (
                      <button
                        key={b.dir}
                        className={`btn dpad__btn dpad__btn--${b.dir}`}
                        disabled={!canAppend(input, b.dir, cap.rank)}
                        onClick={() => press(b.dir)}
                      >
                        {b.arrow}
                        <small>{b.label}</small>
                      </button>
                    ))}
                  </div>
                  <div className="answer__actions">
                    <button className="btn" onClick={() => setInput(input.slice(0, -1))} disabled={!input}>1つ戻す <kbd>BS</kbd></button>
                    <button
                      className="btn btn--primary"
                      disabled={input.length !== cap.rank}
                      onClick={() => dispatch({ type: 'SUBMIT_ANSWER', player: cap.currentPlayer, answer: input })}
                    >
                      回答する <kbd>Enter</kbd>
                    </button>
                  </div>
                </div>
              </>
            )}

            {cap.stage === 'feedback' && result && (
              <div className={`feedback feedback--${result.kind}`}>
                {result.kind === 'correct' ? (
                  <p>
                    正解！ <PlayerTag player={result.player} /> が「{getMonster(result.defId).name}」を捕獲しました。
                  </p>
                ) : (
                  <>
                    <p>
                      {result.kind === 'timeout' ? '時間切れ' : '不正解'}… 正しい経路は
                      「{describePattern(getMonster(result.defId).path)}」（{getMonster(result.defId).name}）
                    </p>
                    <MovementCard screenPath={getMonster(result.defId).path} progress={animStep} size={120} className="feedback__card" />
                  </>
                )}
                {result.grants && animDone && (
                  <ul className="feedback__grants">
                    <li>失敗が{cfg.maxCaptureFailures}回に達したため、ランダムに付与：</li>
                    {result.grants.map((g) => (
                      <li key={g.player}>
                        <PlayerTag player={g.player} /> ← {getMonster(g.defId).name}
                      </li>
                    ))}
                  </ul>
                )}
                <button className="btn btn--primary" disabled={!animDone} onClick={() => dispatch({ type: 'ACK_CAPTURE_RESULT' })}>
                  次へ <kbd>Enter</kbd>
                </button>
              </div>
            )}
          </div>
          <TeamPanel player="P2" team={state.teams.P2} />
        </aside>
      </div>
    </div>
  );
}
