import { RuleGuide } from './RuleGuide';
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
import { useMatchInfo } from '../hooks/useMatch';
import { ONLINE_TIMING } from '../net/protocol';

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
  const match = useMatchInfo();
  const isLocal = match.mode.kind === 'local';
  const myTurn = match.controls.includes(cap.currentPlayer);

  // ランクが変わったら準備画面に戻す
  useEffect(() => setRevealStarted(false), [cap.rank, state.matchNumber]);

  // CPU・オンラインは両者そろって自動で記憶を始める
  const leadLeft = useCountdown(ONLINE_TIMING.revealLeadSeconds, !isLocal && cap.stage === 'reveal' && !revealStarted, () => setRevealStarted(true), `${cap.rank}-${state.matchNumber}`);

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
    () => {
      // 自分の番なら時間切れを申告。相手の番は、相手が申告しないとき（切断など）だけ少し待って代わりに申告
      if (myTurn) dispatch({ type: 'CAPTURE_TIMEOUT', player: cap.currentPlayer });
      else if (match.mode.kind === 'online') {
        window.setTimeout(() => dispatch({ type: 'CAPTURE_TIMEOUT', player: cap.currentPlayer }), ONLINE_TIMING.timeoutGraceSeconds * 1000);
      }
    },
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
    if (cap.stage === 'answer' && !hiding && !isMiss(here) && myTurn) cls.push('is-pickable');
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
    if (cap.stage !== 'answer' || hiding || isMiss({ x, y }) || !myTurn) return;
    dispatch({ type: 'SUBMIT_ANSWER', player: cap.currentPlayer, answer: { x, y } });
  };

  // キーボード：Enter/Space＝記憶スタート・次へ
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
      if (cap.stage === 'reveal' && !revealStarted && isLocal) {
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
    const who = match.labelOf(cap.currentPlayer);
    hudSub = (
      <>
        <PlayerTag player={cap.currentPlayer} /> の番{who && <span className="hud__who">（{who === 'CPU' ? 'CPUが探し中…' : who === '相手' ? '相手が探し中…' : who}）</span>}
      </>
    );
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
          中央の4体と足取りを{cfg.revealSeconds}秒で覚える。先攻 <PlayerTag player={cap.starter} />
        </p>
        {isLocal ? (
          <button className="btn btn--primary btn--large" onClick={() => setRevealStarted(true)}>
            記憶をはじめる <KeyHint k="Enter" />
          </button>
        ) : (
          <span className="bb-count">{Math.max(1, Math.ceil(leadLeft))}</span>
        )}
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
      guide={<RuleGuide phase="capture" config={cfg} paused={cap.stage === 'reveal' && revealStarted} />}
      hud={
        <Hud teams={state.teams} active={hudActive} title={<>RANK {roman(cap.rank)}<span className="hud__title-ja">記憶と捕獲</span></>} sub={hudSub}>
          {timer}
        </Hud>
      }
      left={<Roster player="P1" entries={state.teams.P1.map((defId) => ({ defId }))} />}
      right={
        <>
          {cap.stage !== 'reveal' && (
          <Tablet className="tablet--command">

            {cap.stage === 'answer' && (
              <div className="quarry">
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
                {match.controls.length > 0 && (
                  <button className={`btn btn--primary ${animDone ? 'is-auto' : ''}`} disabled={!animDone} onClick={() => dispatch({ type: 'ACK_CAPTURE_RESULT' })}>
                    次へ <KeyHint k="Enter" />
                  </button>
                )}
              </div>
            )}
          </Tablet>
          )}
          <Roster player="P2" entries={state.teams.P2.map((defId) => ({ defId }))} />
        </>
      }
    >
      <Board size={cfg.boardSize} renderCell={renderCell} cellClass={cellClass} cellBadge={cellBadge} onCellClick={onCell} overlay={overlay} />
    </Stage>
  );
}
