import { useEffect, useState, type ReactNode } from 'react';
import type { Action, Dir, GameState } from '../types/game';
import { getMonster } from '../data/monsters';
import { UI_TIMING } from '../data/gameConfig';
import { canAppend, describePattern } from '../engine/patterns';
import { sameCoord } from '../engine/movement';
import { Board } from './Board';
import { Monster } from './Monster';
import { MovementCard } from './MovementCard';
import { BoardBanner, Hud, KeyHint, PlayerTag, Roster, Stage, Tablet, TimerBar, roman, useCountdown } from './common';

interface Props {
  state: GameState;
  dispatch: (a: Action) => boolean;
}

const DIR_BUTTONS: { dir: Dir; label: string }[] = [
  { dir: 'U', label: '前' },
  { dir: 'L', label: '左' },
  { dir: 'R', label: '右' },
  { dir: 'D', label: '後' },
];

const ROT: Record<Dir, number> = { U: 0, R: 90, D: 180, L: 270 };
export function ArrowGlyph({ dir }: { dir: Dir }) {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" style={{ transform: `rotate(${ROT[dir]}deg)` }} aria-hidden="true">
      <path d="M12 3 21 13h-6v8H9v-8H3Z" fill="currentColor" />
    </svg>
  );
}

export function CapturePhase({ state, dispatch }: Props) {
  const cap = state.capture!;
  const cfg = state.config;
  const [revealStarted, setRevealStarted] = useState(false);
  const [input, setInput] = useState('');
  const [animStep, setAnimStep] = useState(0);

  // ランクが変わったら準備画面に戻す
  useEffect(() => setRevealStarted(false), [cap.rank, state.matchNumber]);
  // 回答者・対象が変わったら入力をリセット
  const attemptKey = `${cap.rank}-${cap.target}-${cap.currentPlayer}-${cap.failuresOnTarget}-${cap.stage}`;
  useEffect(() => setInput(''), [attemptKey]);

  const revealLeft = useCountdown(cfg.revealSeconds, cap.stage === 'reveal' && revealStarted, () => dispatch({ type: 'END_REVEAL' }), cap.rank);
  const answerLeft = useCountdown(
    cfg.answerSeconds,
    cap.stage === 'answer',
    () => dispatch({ type: 'CAPTURE_TIMEOUT', player: cap.currentPlayer }),
    attemptKey,
  );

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
    if (i < 0) return null;
    const id = cap.candidates[i];
    const owner = ownerOf(id);
    if (cap.stage === 'reveal') {
      return revealStarted ? <Monster defId={id} owner={null} showCard variant="large" /> : <Monster defId={id} owner={null} faceDown />;
    }
    if (owner) return <Monster defId={id} owner={owner} showCard variant="large" />;
    if (result && result.defId === id && result.kind !== 'correct') return <Monster defId={id} owner={null} variant="large" />;
    return <Monster defId={id} owner={null} faceDown selected={cap.target === id} />;
  };

  const press = (d: Dir) => canAppend(input, d, cap.rank) && setInput(input + d);

  // キーボード操作
  // 記憶前: Enter/Space=記憶スタート / 回答中: 矢印キー・WASD=方向, Backspace=1つ戻す, Enter=回答 / 結果: Enter=次へ
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key;
      if (cap.stage === 'reveal' && !revealStarted && (k === 'Enter' || k === ' ')) {
        e.preventDefault();
        setRevealStarted(true);
      } else if (cap.stage === 'answer') {
        const map: Record<string, Dir> = {
          ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R',
          w: 'U', s: 'D', a: 'L', d: 'R', W: 'U', S: 'D', A: 'L', D: 'R',
        };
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

  // HUD中央
  const hudActive = cap.stage === 'answer' ? cap.currentPlayer : null;
  let hudSub: ReactNode = `ランク${roman(cap.rank)}＝必ず${cap.rank}マス進む`;
  let timer: ReactNode = null;
  if (cap.stage === 'reveal' && revealStarted) {
    hudSub = '足取りを覚えよ';
    timer = <TimerBar left={revealLeft} total={cfg.revealSeconds} />;
  } else if (cap.stage === 'answer') {
    hudSub = <><PlayerTag player={cap.currentPlayer} /> の回答</>;
    timer = <TimerBar left={answerLeft} total={cfg.answerSeconds} />;
  }

  // 盤上の告知
  let overlay: ReactNode = null;
  if (cap.stage === 'reveal' && !revealStarted) {
    overlay = (
      <BoardBanner>
        <span className="bb-kicker">RANK {roman(cap.rank)}</span>
        <h2 className="bb-title">記憶の儀</h2>
        <p>4体の魔獣の足取りを{cfg.revealSeconds}秒で覚えよ。<br />カードは「上＝前」。先攻 <PlayerTag player={cap.starter} /></p>
        <button className="btn btn--primary btn--large" onClick={() => setRevealStarted(true)}>
          記憶をはじめる <KeyHint k="Enter" />
        </button>
      </BoardBanner>
    );
  } else if (result) {
    overlay = (
      <div key={`${result.kind}-${result.defId}-${cap.failuresOnTarget}`} className={`board-flash board-flash--${result.kind === 'correct' ? 'good' : 'bad'}`}>
        {result.kind === 'correct' ? '捕獲成功' : result.kind === 'timeout' ? '時間切れ' : '不正解'}
      </div>
    );
  }

  return (
    <Stage
      phase="capture"
      hud={
        <Hud teams={state.teams} active={hudActive} title={<>RANK {roman(cap.rank)}<span className="hud__title-ja">記憶と捕獲</span></>} sub={hudSub}>
          {timer}
        </Hud>
      }
      left={<Roster player="P1" entries={state.teams.P1.map((defId) => ({ defId }))} />}
      right={
        <>
          <Tablet title={cap.stage === 'answer' ? '経路を刻め' : cap.stage === 'feedback' ? '審判' : '記憶の儀'} className="tablet--command">
            {cap.stage === 'reveal' && (
              <p className="tablet__lead">{revealStarted ? '盤の中央、4体のカードを覚えよ。' : '準備ができたら記憶をはじめる。'}</p>
            )}

            {cap.stage === 'answer' && (
              <div className="answer">
                <p className="tablet__lead">
                  光る伏せ札の魔獣は、どう進む？
                  {cap.failuresOnTarget > 0 && (
                    <span className="answer__fails">
                      失敗 {cap.failuresOnTarget}/{cfg.maxCaptureFailures}
                    </span>
                  )}
                </p>
                <div className="answer__row">
                  <div className="answer__preview">
                    <MovementCard screenPath={input} size={104} />
                    <span className="answer__steps">
                      {[...Array(cap.rank)].map((_, i) => (
                        <i key={i} className={i < input.length ? 'is-on' : ''} />
                      ))}
                    </span>
                    <small>{input ? describePattern(input) : '未入力'}</small>
                  </div>
                  <div className="dpad">
                    {DIR_BUTTONS.map((b) => (
                      <button
                        key={b.dir}
                        className={`dpad__btn dpad__btn--${b.dir}`}
                        disabled={!canAppend(input, b.dir, cap.rank)}
                        onClick={() => press(b.dir)}
                        aria-label={b.label}
                      >
                        <ArrowGlyph dir={b.dir} />
                        <small>{b.label}</small>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="actions">
                  <button className="btn" onClick={() => setInput(input.slice(0, -1))} disabled={!input}>
                    戻す <KeyHint k="BS" />
                  </button>
                  <button
                    className="btn btn--primary"
                    disabled={input.length !== cap.rank}
                    onClick={() => dispatch({ type: 'SUBMIT_ANSWER', player: cap.currentPlayer, answer: input })}
                  >
                    回答 <KeyHint k="Enter" />
                  </button>
                </div>
                <p className="hint">矢印キー / WASD でも入力できる</p>
              </div>
            )}

            {cap.stage === 'feedback' && result && (
              <div className={`verdict verdict--${result.kind}`}>
                {result.kind === 'correct' ? (
                  <>
                    <Monster defId={result.defId} owner={result.player} variant="panel" showCard />
                    <p>
                      <PlayerTag player={result.player} /> が<br />
                      <strong>{getMonster(result.defId).name}</strong> を仲間にした
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      正しい足取りは <strong>{describePattern(getMonster(result.defId).path)}</strong>
                      <br />
                      <small>{getMonster(result.defId).name}</small>
                    </p>
                    <MovementCard screenPath={getMonster(result.defId).path} progress={animStep} size={132} className="verdict__card" />
                  </>
                )}
                {result.grants && animDone && (
                  <ul className="verdict__grants">
                    <li>失敗が{cfg.maxCaptureFailures}回に達した。魔獣が自ら仲間に加わる。</li>
                    {result.grants.map((g) => (
                      <li key={g.player}>
                        <PlayerTag player={g.player} /> ← {getMonster(g.defId).name}
                      </li>
                    ))}
                  </ul>
                )}
                <button className="btn btn--primary" disabled={!animDone} onClick={() => dispatch({ type: 'ACK_CAPTURE_RESULT' })}>
                  次へ <KeyHint k="Enter" />
                </button>
              </div>
            )}
          </Tablet>
          <Roster player="P2" entries={state.teams.P2.map((defId) => ({ defId }))} />
        </>
      }
    >
      <Board
        size={cfg.boardSize}
        renderCell={renderCell}
        cellClass={(x, y) => (slotIndexAt(x, y) >= 0 ? 'is-slot' : '')}
        overlay={overlay}
      />
    </Stage>
  );
}
