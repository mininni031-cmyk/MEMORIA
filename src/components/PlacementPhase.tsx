import { RuleGuide } from './RuleGuide';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Action, GameState, PlayerId } from '../types/game';
import { getMonster } from '../data/monsters';
import { describePattern } from '../engine/patterns';
import { FLAG_ITEM, isDraftComplete, isInPlacementZone, itemAt, suggestPlacement } from '../engine/placement';
import { Board, DND_TYPE } from './Board';
import { Flag } from './Flag';
import { FlipContext, Monster } from './Monster';
import { useMatchInfo } from '../hooks/useMatch';
import { applyAction } from '../engine/gameState';
import { BoardBanner, Crest, Hud, KeyHint, PLAYER_NAME, PlayerTag, Roster, Stage, Tablet, roman } from './common';

interface Props {
  state: GameState;
  dispatch: (a: Action) => boolean;
  /** まとめて送る（オンラインの布陣確定） */
  dispatchMany?: (as: Action[]) => void;
}

/** 端末受け渡し（相手の配置を隠す幕） */
export function Handoff({ player, title, lines, action, onGo }: { player: PlayerId; title: string; lines: string[]; action: string; onGo: () => void }) {
  return (
    <div className={`curtain curtain--${player.toLowerCase()}`}>
      <div className="curtain__crest">
        <Crest player={player} size={120} />
      </div>
      <span className="curtain__kicker">PLAYER {player === 'P1' ? 1 : 2}</span>
      <h2 className="curtain__title">{title}</h2>
      {lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
      <button className="btn btn--primary btn--large" onClick={onGo}>
        {action} <KeyHint k="Enter" />
      </button>
    </div>
  );
}

function PlacementBoard({ state, dispatch, waiting }: Props & { waiting?: string | null }) {
  const pl = state.placement!;
  const cfg = state.config;
  const player = pl.current;
  const match = useMatchInfo();
  const flip = match.viewer === 'P2';
  const [selected, setSelected] = useState<string>(FLAG_ITEM);

  useEffect(() => setSelected(FLAG_ITEM), [player, pl.stage]);

  // キーボード操作：0=旗 / 1〜5=ランクのモンスター / Enter=開始・確定・バトル開始
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || waiting) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (pl.stage === 'handoff') dispatch({ type: 'START_PLACING', player: pl.current });
        else if (pl.stage === 'reveal') dispatch({ type: 'START_BATTLE' });
        else if (isDraftComplete(pl.drafts[pl.current])) dispatch({ type: 'CONFIRM_PLACEMENT', player: pl.current });
      } else if (pl.stage === 'placing' && /^[0-9]$/.test(e.key)) {
        if (e.key === '0') setSelected(FLAG_ITEM);
        const id = state.teams[pl.current].find((m) => getMonster(m).rank === Number(e.key));
        if (id) setSelected(id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (pl.stage === 'handoff' && match.mode.kind === 'local') {
    return (
      <Handoff
        player={player}
        title={`${PLAYER_NAME[player]}の布陣`}
        lines={[
          `${player} に画面を渡してください。${player === 'P2' ? 'P1の布陣は見えません。' : '相手は画面を見ないでください。'}`,
          `${player === 'P1' ? '下側' : '上側'}2列（18マス）に、旗1本と魔獣5体を置きます。`,
        ]}
        action="布陣をはじめる"
        onGo={() => dispatch({ type: 'START_PLACING', player })}
      />
    );
  }

  const reveal = pl.stage === 'reveal';
  // CPU・オンライン：相手の布陣中・確定後の待ち
  const visible: PlayerId[] = reveal ? ['P1', 'P2'] : [player];
  const draft = pl.drafts[player];

  const renderCell = (x: number, y: number) => {
    for (const p of visible) {
      const it = itemAt(pl.drafts[p], { x, y });
      if (!it) continue;
      const body = it === FLAG_ITEM ? <Flag owner={p} /> : <Monster defId={it} owner={p} showCard selected={!reveal && it === selected} />;
      if (reveal) return body;
      // 置いた駒はドラッグで置き直せる
      return (
        <div
          className="drag-piece"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(DND_TYPE, it);
            e.dataTransfer.effectAllowed = 'move';
            setSelected(it);
          }}
        >
          {body}
        </div>
      );
    }
    return null;
  };

  /** ドラッグ＆ドロップ：空きマスなら置く／置き直す。別の駒の上なら入れ替える */
  const onDrop = (x: number, y: number, item: string) => {
    if (reveal) return;
    const valid = item === FLAG_ITEM || state.teams[player].includes(item);
    const pos = { x, y };
    if (!valid || !isInPlacementZone(player, pos, cfg)) return;
    const other = itemAt(draft, pos);
    if (other === item) return;
    const from = item === FLAG_ITEM ? draft.flag : draft.monsters[item];
    if (other) {
      dispatch({ type: 'REMOVE_ITEM', player, item: other });
      if (from) {
        dispatch({ type: 'REMOVE_ITEM', player, item });
        dispatch({ type: 'PLACE_ITEM', player, item: other, pos: from });
      }
    }
    dispatch({ type: 'PLACE_ITEM', player, item, pos });
    setSelected(item);
  };

  /** 右クリック：自分の駒を外す */
  const onRightClick = (x: number, y: number) => {
    if (reveal) return;
    const it = itemAt(draft, { x, y });
    if (it) dispatch({ type: 'REMOVE_ITEM', player, item: it });
  };

  const onCell = (x: number, y: number) => {
    if (reveal) return;
    const pos = { x, y };
    const existing = itemAt(draft, pos);
    if (existing && existing !== selected) {
      setSelected(existing); // 置いた駒をクリック → 選択し直し
      return;
    }
    if (!isInPlacementZone(player, pos, cfg)) return;
    if (dispatch({ type: 'PLACE_ITEM', player, item: selected, pos })) {
      const items = [FLAG_ITEM, ...state.teams[player]];
      const placedNow = (it: string) => it === selected || (it === FLAG_ITEM ? !!draft.flag : !!draft.monsters[it]);
      const next = items.find((it) => !placedNow(it));
      if (next) setSelected(next);
    }
  };

  const autoPlace = () => {
    for (const it of [FLAG_ITEM, ...state.teams[player]]) dispatch({ type: 'REMOVE_ITEM', player, item: it });
    for (const { item, pos } of suggestPlacement(player, state.teams[player], cfg, Math.floor(Math.random() * 1e9))) {
      dispatch({ type: 'PLACE_ITEM', player, item, pos });
    }
  };

  const items = [FLAG_ITEM, ...state.teams[player]];
  const placedPos = (it: string) => (it === FLAG_ITEM ? draft.flag : draft.monsters[it]);
  const placedCount = items.filter((it) => placedPos(it)).length;

  const palette = (
    <section className={`roster roster--palette roster--${player.toLowerCase()}`}>
      <h3 className="roster__title">
        <Crest player={player} size={20} />
        配置する駒
        <span className="roster__count">{placedCount}/6</span>
      </h3>
      <ul className="roster__list">
        {items.map((it) => {
          const def = it === FLAG_ITEM ? null : getMonster(it);
          return (
            <li key={it}>
              <button
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(DND_TYPE, it);
                  e.dataTransfer.effectAllowed = 'move';
                  setSelected(it);
                }}
                className={`unit is-clickable ${selected === it ? 'is-selected' : ''} ${placedPos(it) ? 'is-placed' : ''}`}
                onClick={() => setSelected(it)}
              >
                <span className="unit__rank">{def ? roman(def.rank) : '旗'}</span>
                {def ? (
                  <Monster defId={it} owner={player} variant="panel" showCard />
                ) : (
                  <span className="unit__flag">
                    <Flag owner={player} />
                  </span>
                )}
                <span className="unit__meta">
                  <strong>{def ? def.name : '旗'}</strong>
                  <small>{def ? describePattern(def.path) : '奪われたら敗北'}</small>
                  <em className={`unit__note ${placedPos(it) ? 'is-ok' : ''}`}>{placedPos(it) ? '配置済み' : '未配置'}</em>
                </span>
                <span className="key">{def ? def.rank : 0}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );

  const rosterOf = (p: PlayerId) => <Roster player={p} entries={state.teams[p].map((defId) => ({ defId }))} />;

  return (
    <FlipContext.Provider value={flip}>
    <Stage
      phase="placement"
      guide={<RuleGuide phase="placement" config={cfg} />}
      guideSide="right"
      hud={
        <Hud
          teams={state.teams}
          active={reveal ? null : player}
          title={<>FORMATION<span className="hud__title-ja">{reveal ? '布陣公開' : '布陣'}</span></>}
          sub={reveal ? '両軍の布陣がそろった' : <><PlayerTag player={player} /> が自陣2列に配置中</>}
        />
      }
      left={reveal ? rosterOf('P1') : palette}
      right={
        <>
          {!reveal && !waiting && (
            <Tablet className="tablet--command">
              <div className="actions actions--stack">
                <button className="btn" disabled={!placedPos(selected)} onClick={() => dispatch({ type: 'REMOVE_ITEM', player, item: selected })}>
                  選択中の駒を外す
                </button>
                <button className="btn" onClick={autoPlace}>
                  おまかせ配置
                </button>
                <button className="btn btn--primary" disabled={!isDraftComplete(draft)} onClick={() => dispatch({ type: 'CONFIRM_PLACEMENT', player })}>
                  布陣を確定 <KeyHint k="Enter" />
                </button>
              </div>
            </Tablet>
          )}
          {reveal ? rosterOf('P2') : rosterOf(player === 'P1' ? 'P2' : 'P1')}
        </>
      }
    >
      <Board
        size={cfg.boardSize}
        renderCell={renderCell}
        flip={flip}
        onCellClick={reveal || waiting ? undefined : onCell}
        onCellDrop={reveal || waiting ? undefined : onDrop}
        onCellContextMenu={reveal || waiting ? undefined : onRightClick}
        cellClass={(x, y) => (!reveal && !waiting && isInPlacementZone(player, { x, y }, cfg) ? 'is-zone' : '')}
        overlay={
          waiting ? (
            <BoardBanner at="clear">
              <h2 className="bb-title">{waiting}</h2>
            </BoardBanner>
          ) : reveal ? (
            <BoardBanner at="clear">
              <span className="bb-kicker">FORMATION REVEALED</span>
              <h2 className="bb-title">両軍、布陣完了</h2>
              <p>先攻は <PlayerTag player={cfg.battleFirstPlayer} />。相手の旗を目指せ。</p>
              {match.mode.kind === 'local' ? (
                <button className="btn btn--primary btn--large" onClick={() => dispatch({ type: 'START_BATTLE' })}>
                  戦闘開始 <KeyHint k="Enter" />
                </button>
              ) : (
                <span className="bb-note">まもなく戦闘開始</span>
              )}
            </BoardBanner>
          ) : null
        }
      />
    </Stage>
    </FlipContext.Provider>
  );
}

/**
 * 布陣フェーズの入口。
 * - 同じPC：交互に配置（受け渡し画面あり）
 * - CPU：自分の番だけ配置。CPUは一瞬で置く
 * - オンライン：両者同時に手元で配置し、確定したら自分の番にまとめて送る
 */
export function PlacementPhase({ state, dispatch, dispatchMany }: Props) {
  const match = useMatchInfo();
  const pl = state.placement!;
  const kind = match.mode.kind;
  const me = match.controls[0];

  // ---- オンライン：手元の下書き ----
  const [shadow, setShadow] = useState<GameState | null>(null);
  const [submitted, setSubmitted] = useState<Action[] | null>(null);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    setShadow(null);
    setSubmitted(null);
    setSent(false);
  }, [state.matchNumber]);
  const base = useMemo<GameState | null>(() => {
    if (kind !== 'online' || pl.stage === 'reveal') return null;
    return { ...state, placement: { ...pl, current: me, stage: 'placing', confirmed: { ...pl.confirmed, [me]: false } } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, me, pl.stage === 'reveal', state.matchNumber]);
  const local = shadow ?? base;
  // 1回の操作で複数手（おまかせ配置など）を続けて適用するため、最新の下書きを ref でも持つ
  const localRef = useRef(local);
  localRef.current = local;

  // 自分の番が来たら、確定済みの下書きを送る
  useEffect(() => {
    if (kind !== 'online' || !submitted || sent || !dispatchMany) return;
    if (pl.current !== me || pl.confirmed[me]) return;
    const acts: Action[] = [];
    if (pl.stage === 'handoff') acts.push({ type: 'START_PLACING', player: me });
    acts.push(...submitted);
    dispatchMany(acts);
    setSent(true);
  }, [kind, submitted, sent, pl.current, pl.stage, pl.confirmed, me, dispatchMany]);

  if (kind === 'online' && local && pl.stage !== 'reveal') {
    const shadowDispatch = (a: Action): boolean => {
      if (submitted) return false;
      try {
        const cur = localRef.current!;
        if (a.type === 'CONFIRM_PLACEMENT') {
          const d = cur.placement!.drafts[me];
          if (!isDraftComplete(d)) return false;
          const acts: Action[] = [];
          if (d.flag) acts.push({ type: 'PLACE_ITEM', player: me, item: FLAG_ITEM, pos: d.flag });
          for (const [id, pos] of Object.entries(d.monsters)) if (pos) acts.push({ type: 'PLACE_ITEM', player: me, item: id, pos });
          acts.push({ type: 'CONFIRM_PLACEMENT', player: me });
          setSubmitted(acts);
          return true;
        }
        const next = applyAction(cur, a);
        localRef.current = next;
        setShadow(next);
        return true;
      } catch {
        return false;
      }
    };
    return <PlacementBoard state={local} dispatch={shadowDispatch} waiting={submitted ? '相手の布陣を待っています…' : null} />;
  }

  if (kind === 'watch' && pl.stage !== 'reveal') {
    return <PlacementBoard state={{ ...state, placement: { ...pl, stage: 'placing' } }} dispatch={() => false} waiting={`${pl.current === 'P1' ? '青' : '紅'}の陣が布陣中…`} />;
  }
  if (kind === 'cpu' && pl.stage !== 'reveal' && pl.current !== 'P1') {
    return <PlacementBoard state={{ ...state, placement: { ...pl, current: 'P1', stage: 'placing' } }} dispatch={() => false} waiting="CPUが布陣中…" />;
  }
  if (kind === 'cpu' && pl.stage === 'handoff') {
    return <PlacementBoard state={{ ...state, placement: { ...pl, stage: 'placing' } }} dispatch={() => false} waiting=" " />;
  }
  return <PlacementBoard state={state} dispatch={dispatch} />;
}
