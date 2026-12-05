import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Action, Coord, GameState } from '../types/game';
import { getMonster } from '../data/monsters';
import { UI_TIMING } from '../data/gameConfig';
import { describePattern } from '../engine/patterns';
import { sameCoord } from '../engine/movement';
import { captureLanding, captureRoute } from '../engine/capture';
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
 * 3. 手番のプレイヤーは草むらを1つタップ。魔獣がいればその子が仲間に、空っぽなら外れ
 */
export function CapturePhase({ state, dispatch }: Props) {
  const cap = state.capture!;
  const cfg = state.config;
  const [revealStarted, setRevealStarted] = useState(false);
  const [hiding, setHiding] = useState(false);
  const [animStep, setAnimStep] = useState(0);

  // ランクが変わったら準備画面に戻す
  useEffect(() => setRevealStarted(false), [cap.rank, state.matchNumber]);

  // 公開が終わって回答に入った直後：草むらに隠れて駆け回る演出
  const firstAnswer =
    cap.stage === 'answer' && cap.lastResult === null && cap.missCount === 0 && !cap.capturedBy.P1 && !cap.capturedBy.P2;
  useEffect(() => {
    if (!firstAnswer) return;
    setHiding(true);
    const t = window.setTimeout(() => setHiding(false), UI_TIMING.hideAnimMs);
    return () => window.clearTimeout(t);
  }, [firstAnswer, cap.rank, state.matchNumber]);

  const attemptKey = `${cap.rank}-${cap.currentPlayer}-${cap.missCount}-${cap.remaining.length}-${cap.stage}-${hiding}`;
  const revealLeft = useCountdown(cfg.revealSeconds, cap.stage === 'reveal' && revealStarted, () => dispatch({ type: 'END_REVEAL' }), cap.rank);
  const answerLeft = useCountdown(
    cfg.answerSeconds,
    cap.stage === 'answer' && !hiding,
    () => dispatch({ type: 'CAPTURE_TIMEOUT', player: cap.currentPlayer }),
    attemptKey,
  );

  // 結果：捕まえた魔獣の経路を中央から1マスずつ描く
  const result = cap.stage === 'feedback' ? cap.lastResult : null;
  const caught = result?.kind === 'correct' ? result.defId : null;
  const route = useMemo(() => (caught ? captureRoute(state, caught) : []), [caught, state]);
  useEffect(() => {
    if (!result) return;
    setAnimStep(0);
    if (route.length === 0) return;
    let step = 0;
    const id = window.setInterval(() => {
      step++;
      setAnimStep(step);
      if (step >= route.length) window.clearInterval(id);
    }, UI_TIMING.answerStepMs);
    return () => window.clearInterval(id);
  }, [result, route.length]);
  const animDone = !result || animStep >= route.length;

  // 結果は演出が終わったら自動で次へ（クリック・Enterで早送り）
  useEffect(() => {
    if (cap.stage !== 'feedback' || !animDone || !result) return;
    const ms = result.grants ? UI_TIMING.autoAdvanceGrantMs : UI_TIMING.autoAdvanceMs;
    const t = window.setTimeout(() => dispatch({ type: 'ACK_CAPTURE_RESULT' }), ms);
    return () => window.clearTimeout(t);
  }, [cap.stage, animDone, result, dispatch]);

  const slotIndexAt = (c: Coord) => cfg.captureSlots.findIndex((s) => sameCoord(s, c));
  const caughtStart = caught ? cfg.captureSlots[cap.candidates.indexOf(caught)] : null;
  const isMiss = (c: Coord) => cap.misses.some((m) => sameCoord(m, c));

  // このランクで既に捕まった魔獣（公開済み）
  const takenHere = (['P1', 'P2'] as const)
    .map((p) => ({ p, id: cap.capturedBy[p] }))
    .filter((t): t is { p: 'P1' | 'P2'; id: string } => !!t.id && t.id !== caught);

  const renderCell = (x: number, y: number): ReactNode => {
    const here = { x, y };
    if (cap.stage === 'reveal') {
      const i = slotIndexAt(here);
      if (i < 0) return null;
      const id = cap.candidates[i];
      return revealStarted ? <Monster defId={id} owner={null} showCard variant="large" /> : <Monster defId={id} owner={null} faceDown />;
    }
    if (caught) {
      if (sameCoord(route[route.length - 1], here) && animDone) {
        return (
          <div className="pop">
            <Monster defId={caught} owner={result!.player} />
          </div>
        );
      }
      if (caughtStart && sameCoord(caughtStart, here) && animStep === 0) return <Monster defId={caught} owner={null} />;
    }
    const taken = takenHere.find((t) => sameCoord(captureLanding(state, t.id), here));
    if (taken) return <Monster defId={taken.id} owner={taken.p} />;
    if (isMiss(here)) return <div className="empty-mark" aria-label="空っぽ" />;
    return <Grass rustle={hiding} variant={x * 7 + y * 3} />;
  };

  const cellClass = (x: number, y: number) => {
    const here = { x, y };
    const cls: string[] = [];
    if (cap.stage === 'reveal' && slotIndexAt(here) >= 0) cls.push('is-slot');
    if (cap.stage === 'answer' && !hiding && !isMiss(here)) cls.push('is-pickable');
    if (caught) {
      const ri = route.findIndex((c) => sameCoord(c, here));
      if (ri >= 0 && ri < animStep) cls.push(ri === route.length - 1 ? 'is-landing' : 'is-route');
      if (caughtStart && sameCoord(caughtStart, here)) cls.push('is-start');
    }
    if (result?.kind === 'wrong' && result.answer && sameCoord(result.answer, here)) cls.push('is-wrong-pick');
    return cls.join(' ');
  };

  const cellBadge = (x: number, y: number) => {
    if (!caught) return null;
    const ri = route.findIndex((c) => sameCoord(c, { x, y }));
    return ri >= 0 && ri < animStep ? ri + 1 : null;
  };

  const onCell = (x: number, y: number) => {
    if (cap.stage === 'feedback' && animDone) {
      dispatch({ type: 'ACK_CAPTURE_RESULT' }); // 早送り
      return;
    }
    if (cap.stage !== 'answer' || hiding || isMiss({ x, y })) return;
    dispatch({ type: 'SUBMIT_ANSWER', player: cap.currentPlayer, answer: { x, y } });
  };

  // キーボード：Enter/Space＝記憶スタート・次へ
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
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
  }, [cap.stage, revealStarted, animDone, dispatch]);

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
          欲しい魔獣がいる草むらを当てれば仲間になる。先攻 <PlayerTag player={cap.starter} />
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
      <div key={`${result.kind}-${cap.missCount}-${cap.remaining.length}`} className={`board-flash board-flash--${caught ? 'good' : 'bad'}`}>
        {caught ? '捕獲成功' : result.kind === 'timeout' ? '時間切れ' : '空っぽ'}
      </div>
    );
  }

  const hidden = cap.remaining;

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
          <Tablet title={cap.stage === 'answer' ? '魔獣を探せ' : cap.stage === 'feedback' ? '審判' : '記憶の儀'} className="tablet--command">
            {cap.stage === 'reveal' && (
              <p className="tablet__lead">{revealStarted ? 'どの位置に、どの足取りの魔獣がいるかを覚えよ。' : '準備ができたら記憶をはじめる。'}</p>
            )}

            {cap.stage === 'answer' && (
              <div className="quarry">
                <p className="tablet__lead">
                  {hiding ? (
                    '草むらに隠れて移動中…'
                  ) : (
                    <>
                      <PlayerTag player={cap.currentPlayer} /> の番。欲しい魔獣が着地した草むらをクリック。
                    </>
                  )}
                </p>
                <p className="quarry__label">草むらに潜む魔獣</p>
                <ul className="quarry__list">
                  {hidden.map((id) => {
                    const src = monsterImage(getMonster(id));
                    return (
                      <li key={id} title={getMonster(id).name}>
                        <span className="quarry__portrait">{src ? <img src={src} alt="" /> : <Monster defId={id} owner={null} />}</span>
                        <small>{getMonster(id).name}</small>
                      </li>
                    );
                  })}
                </ul>
                <span className="answer__fails">
                  外れ {cap.missCount}/{cfg.maxCaptureFailures}
                </span>
              </div>
            )}

            {cap.stage === 'feedback' && result && (
              <div className={`verdict verdict--${result.kind}`}>
                {caught ? (
                  <>
                    <p>
                      <PlayerTag player={result.player} /> が<br />
                      <strong>{getMonster(caught).name}</strong> を捕まえた
                      <br />
                      <small>足取り：{describePattern(getMonster(caught).path)}</small>
                    </p>
                    <MovementCard screenPath={getMonster(caught).path} progress={animStep} size={112} className="verdict__card" />
                  </>
                ) : (
                  <p>
                    {result.kind === 'timeout' ? '時間切れ。' : 'その草むらは空っぽだった。'}
                    <br />
                    <small>
                      外れ {cap.missCount}/{cfg.maxCaptureFailures}
                    </small>
                  </p>
                )}
                {result.grants && animDone && (
                  <ul className="verdict__grants">
                    <li>外れが{cfg.maxCaptureFailures}回に達した。魔獣が自ら仲間に加わる。</li>
                    {result.grants.map((g) => (
                      <li key={g.player}>
                        <PlayerTag player={g.player} /> ← {getMonster(g.defId).name}
                      </li>
                    ))}
                  </ul>
                )}
                <button className={`btn btn--primary ${animDone ? 'is-auto' : ''}`} disabled={!animDone} onClick={() => dispatch({ type: 'ACK_CAPTURE_RESULT' })}>
                  次へ <KeyHint k="Enter" />
                </button>
                {animDone && <p className="hint">まもなく自動で次へ進む</p>}
              </div>
            )}
          </Tablet>
          <Roster player="P2" entries={state.teams.P2.map((defId) => ({ defId }))} />
        </>
      }
    >
      <Board size={cfg.boardSize} renderCell={renderCell} cellClass={cellClass} cellBadge={cellBadge} onCellClick={onCell} overlay={overlay} />
    </Stage>
  );
}
