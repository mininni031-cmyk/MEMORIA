import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Action, Coord, GameState } from '../types/game';
import { getMonster } from '../data/monsters';
import { UI_OPTIONS, UI_TIMING } from '../data/gameConfig';
import { describePattern } from '../engine/patterns';
import { sameCoord } from '../engine/movement';
import { captureRoute } from '../engine/capture';
import { Board } from './Board';
import { Grass } from './Grass';
import { Monster } from './Monster';
import { MovementCard } from './MovementCard';
import { monsterImage } from './assetRegistry';
import { BoardBanner, Hud, KeyHint, PlayerTag, Roster, Stage, Tablet, TimerBar, roman, useCountdown } from './common';

interface Props {
  state: GameState;
  dispatch: (a: Action) => boolean;
}

/**
 * 記憶・捕獲フェーズ
 * 1. 中央4マスで魔獣と移動カードを公開（記憶）
 * 2. 盤全体が草むらになり、魔獣は隠れたまま自分の経路どおりに移動
 * 3. 「〇〇はどこ？」→ 着地点の草むらをタップ → 正解／不正解
 */
export function CapturePhase({ state, dispatch }: Props) {
  const cap = state.capture!;
  const cfg = state.config;
  const n = cfg.boardSize;
  const [revealStarted, setRevealStarted] = useState(false);
  const [hiding, setHiding] = useState(false);
  const [animStep, setAnimStep] = useState(0);
  /** 手番プレイヤーが狙っている魔獣 */
  const [chosen, setChosen] = useState<string | null>(null);
  const chosenRef = useRef<string | null>(null);
  chosenRef.current = chosen;

  // ランクが変わったら準備画面に戻す
  useEffect(() => setRevealStarted(false), [cap.rank, state.matchNumber]);

  // 公開が終わって回答に入った直後：草むらに隠れて駆け回る演出
  const firstAnswer =
    cap.stage === 'answer' && cap.lastResult === null && Object.keys(cap.failures).length === 0 && !cap.capturedBy.P1 && !cap.capturedBy.P2;
  useEffect(() => {
    if (!firstAnswer) return;
    setHiding(true);
    const t = window.setTimeout(() => setHiding(false), UI_TIMING.hideAnimMs);
    return () => window.clearTimeout(t);
  }, [firstAnswer, cap.rank, state.matchNumber]);

  const failSum = Object.values(cap.failures).reduce((a, b) => a + b, 0);
  const attemptKey = `${cap.rank}-${cap.currentPlayer}-${failSum}-${cap.remaining.length}-${cap.stage}-${hiding}`;
  useEffect(() => setChosen(null), [attemptKey]);
  const revealLeft = useCountdown(cfg.revealSeconds, cap.stage === 'reveal' && revealStarted, () => dispatch({ type: 'END_REVEAL' }), cap.rank);
  const answerLeft = useCountdown(
    cfg.answerSeconds,
    cap.stage === 'answer' && !hiding,
    () => dispatch({ type: 'CAPTURE_TIMEOUT', player: cap.currentPlayer, defId: chosenRef.current }),
    attemptKey,
  );

  // 結果：正しい経路を1マスずつ盤上に描く
  const result = cap.stage === 'feedback' ? cap.lastResult : null;
  const route = useMemo(() => (result?.defId ? captureRoute(state, result.defId) : []), [result, state]);
  useEffect(() => {
    if (!result) return;
    setAnimStep(0);
    let step = 0;
    const ms = result.kind === 'correct' ? UI_TIMING.moveStepMs : UI_TIMING.answerStepMs;
    const id = window.setInterval(() => {
      step++;
      setAnimStep(step);
      if (step >= route.length) window.clearInterval(id);
    }, ms);
    return () => window.clearInterval(id);
  }, [result, route.length]);
  const animDone = !result || animStep >= route.length;

  const slotIndexAt = (c: Coord) => cfg.captureSlots.findIndex((s) => sameCoord(s, c));
  const targetStart = chosen ? cfg.captureSlots[cap.candidates.indexOf(chosen)] : null;
  const resultStart = result?.defId ? cfg.captureSlots[cap.candidates.indexOf(result.defId)] : null;

  const renderCell = (x: number, y: number): ReactNode => {
    const here = { x, y };
    const i = slotIndexAt(here);
    if (cap.stage === 'reveal') {
      if (i < 0) return null;
      const id = cap.candidates[i];
      return revealStarted ? <Monster defId={id} owner={null} showCard variant="large" /> : <Monster defId={id} owner={null} faceDown />;
    }
    if (result?.defId) {
      const ri = route.findIndex((c) => sameCoord(c, here));
      if (ri === route.length - 1 && animDone) {
        return (
          <div className="pop">
            <Monster defId={result.defId!} owner={result.kind === 'correct' ? result.player : null} />
          </div>
        );
      }
      if (resultStart && sameCoord(resultStart, here) && animStep === 0) {
        return <Monster defId={result.defId!} owner={null} />;
      }
    }
    return <Grass rustle={hiding} variant={x * 7 + y * 3} />;
  };

  const cellClass = (x: number, y: number) => {
    const here = { x, y };
    const cls: string[] = [];
    if (cap.stage === 'reveal' && slotIndexAt(here) >= 0) cls.push('is-slot');
    if (cap.stage === 'answer' && !hiding && chosen) cls.push('is-pickable');
    if (cap.stage === 'answer' && !hiding && UI_OPTIONS.showTargetStart && targetStart && sameCoord(targetStart, here)) cls.push('is-start');
    if (result) {
      const ri = route.findIndex((c) => sameCoord(c, here));
      if (ri >= 0 && ri < animStep) cls.push(ri === route.length - 1 ? 'is-landing' : 'is-route');
      if (resultStart && sameCoord(resultStart, here)) cls.push('is-start');
      if (result.answer && sameCoord(result.answer, here)) cls.push('is-wrong-pick');
    }
    return cls.join(' ');
  };

  const cellBadge = (x: number, y: number) => {
    if (!result) return null;
    const ri = route.findIndex((c) => sameCoord(c, { x, y }));
    return ri >= 0 && ri < animStep ? ri + 1 : null;
  };

  const onCell = (x: number, y: number) => {
    if (cap.stage !== 'answer' || hiding || !chosen) return;
    dispatch({ type: 'SUBMIT_ANSWER', player: cap.currentPlayer, defId: chosen, answer: { x, y } });
  };

  // キーボード：Enter/Space＝記憶スタート・次へ
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (cap.stage === 'answer' && !hiding && /^[1-4]$/.test(e.key)) {
        const id = cap.candidates[Number(e.key) - 1];
        if (id && cap.remaining.includes(id)) setChosen(id);
        return;
      }
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (cap.stage === 'reveal' && !revealStarted) {
        e.preventDefault();
        setRevealStarted(true);
      } else if (cap.stage === 'feedback' && animDone) {
        e.preventDefault();
        dispatch({ type: 'ACK_CAPTURE_RESULT' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cap.stage, cap.candidates, cap.remaining, hiding, revealStarted, animDone, dispatch]);

  // HUD中央
  const hudActive = cap.stage === 'answer' && !hiding ? cap.currentPlayer : null;
  let hudSub: ReactNode = `ランク${roman(cap.rank)}＝必ず${cap.rank}マス進む`;
  let timer: ReactNode = null;
  if (cap.stage === 'reveal' && revealStarted) {
    hudSub = '位置と足取りを覚えよ';
    timer = <TimerBar left={revealLeft} total={cfg.revealSeconds} />;
  } else if (cap.stage === 'answer' && hiding) {
    hudSub = '魔獣が草むらへ散っていく…';
  } else if (cap.stage === 'answer') {
    hudSub = <><PlayerTag player={cap.currentPlayer} /> の番</>;
    timer = <TimerBar left={answerLeft} total={cfg.answerSeconds} />;
  }

  // 盤上の告知
  let overlay: ReactNode = null;
  if (cap.stage === 'reveal' && !revealStarted) {
    overlay = (
      <BoardBanner>
        <span className="bb-kicker">RANK {roman(cap.rank)}</span>
        <h2 className="bb-title">記憶の儀</h2>
        <p>
          中央の4体と、その足取りを{cfg.revealSeconds}秒で覚えよ。
          <br />
          魔獣は草むらに隠れ、足取りどおりに{cap.rank}マス進む。
          <br />
          先攻 <PlayerTag player={cap.starter} />
        </p>
        <button className="btn btn--primary btn--large" onClick={() => setRevealStarted(true)}>
          記憶をはじめる <KeyHint k="Enter" />
        </button>
      </BoardBanner>
    );
  } else if (hiding) {
    overlay = <div className="board-flash board-flash--hide">草むらへ</div>;
  } else if (result && animDone) {
    overlay = (
      <div key={`${result.kind}-${result.defId}-${failSum}`} className={`board-flash board-flash--${result.kind === 'correct' ? 'good' : 'bad'}`}>
        {result.kind === 'correct' ? '捕獲成功' : result.kind === 'timeout' ? '時間切れ' : 'はずれ'}
      </div>
    );
  }

  // 選択パネルは盤中央2×2と同じ並び（左上・右上・左下・右下）
  const slotXs = [...new Set(cfg.captureSlots.map((c) => c.x))].sort((a, b) => a - b);
  const slotOrder = cfg.captureSlots
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.y - b.c.y || a.c.x - b.c.x)
    .map((o) => o.i);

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
          <Tablet title={cap.stage === 'answer' ? '欲しい魔獣を当てよ' : cap.stage === 'feedback' ? '審判' : '記憶の儀'} className="tablet--command">
            {cap.stage === 'reveal' && (
              <p className="tablet__lead">{revealStarted ? 'どの位置に、どの足取りの魔獣がいるかを覚えよ。' : '準備ができたら記憶をはじめる。'}</p>
            )}

            {cap.stage === 'answer' && (
              <div className="quarry">
                <p className="tablet__lead">
                  {hiding ? (
                    '魔獣が草むらに隠れて移動中…'
                  ) : (
                    <>
                      <PlayerTag player={cap.currentPlayer} /> の番。欲しい魔獣を選び、その魔獣が着地した草むらをクリック。
                    </>
                  )}
                </p>
                <div className="pick-grid" style={{ gridTemplateColumns: `repeat(${slotXs.length}, 1fr)` }}>
                  {slotOrder.map((i) => {
                    const id = cap.candidates[i];
                    const def = getMonster(id);
                    const owner = cap.capturedBy.P1 === id ? 'P1' : cap.capturedBy.P2 === id ? 'P2' : null;
                    const img = monsterImage(def);
                    const fails = cap.failures[id] ?? 0;
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`pick ${chosen === id ? 'is-chosen' : ''} ${owner ? `is-taken is-taken--${owner.toLowerCase()}` : ''}`}
                        disabled={hiding || !!owner}
                        onClick={() => setChosen(id)}
                      >
                        <span className="pick__img">{img ? <img src={img} alt="" /> : <Monster defId={id} owner={null} />}</span>
                        <span className="pick__name">{def.name}</span>
                        {owner ? (
                          <span className="pick__tag">{owner === 'P1' ? '青の陣' : '紅の陣'}</span>
                        ) : fails > 0 ? (
                          <span className="pick__fails">失敗 {fails}/{cfg.maxCaptureFailures}</span>
                        ) : null}
                        <span className="key">{i + 1}</span>
                      </button>
                    );
                  })}
                </div>
                {!hiding && (
                  <p className="hint">
                    {chosen
                      ? `「${getMonster(chosen).name}」を狙う。${UI_OPTIONS.showTargetStart ? '紫の枠が出発地点。' : ''}盤の草むらをクリック。`
                      : 'まず欲しい魔獣を選ぶ（1〜4キーでも選べる）。'}
                  </p>
                )}
              </div>
            )}

            {cap.stage === 'feedback' && result && (
              <div className={`verdict verdict--${result.kind}`}>
                {result.kind === 'correct' ? (
                  <p>
                    <PlayerTag player={result.player} /> が<br />
                    <strong>{getMonster(result.defId!).name}</strong> を捕まえた
                  </p>
                ) : result.defId ? (
                  <p>
                    {result.kind === 'timeout' ? '時間切れ。' : 'そこにはいなかった。'}
                    <br />
                    <strong>{getMonster(result.defId).name}</strong> の足取りは {describePattern(getMonster(result.defId).path)}
                  </p>
                ) : (
                  <p>時間切れ。魔獣を選ばないまま時が過ぎた。</p>
                )}
                {result.defId && (
                  <MovementCard screenPath={getMonster(result.defId).path} progress={animStep} size={120} className="verdict__card" />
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
      <Board size={n} renderCell={renderCell} cellClass={cellClass} cellBadge={cellBadge} onCellClick={onCell} overlay={overlay} />
    </Stage>
  );
}
