import { useEffect, useMemo, useState } from 'react';
import type { Action, Coord, GameState, MonsterPiece } from '../types/game';
import { getMonster } from '../data/monsters';
import { UI_TIMING } from '../data/gameConfig';
import { BLOCK_REASON_TEXT, evaluateMove, isFlagProtected } from '../engine/collision';
import { mustPass } from '../engine/battle';
import { sameCoord } from '../engine/movement';
import { describePattern } from '../engine/patterns';
import { Board } from './Board';
import { Flag } from './Flag';
import { Monster } from './Monster';
import { PlayerTag, TeamPanel } from './common';

interface Props {
  state: GameState;
  dispatch: (a: Action) => boolean;
  /** 結果画面での読み取り専用表示 */
  readOnly?: boolean;
}

interface Anim {
  uid: string;
  route: Coord[];
  step: number; // -1 = 移動元
  swapUid?: string;
  from: Coord;
}

export function BattlePhase({ state, dispatch, readOnly = false }: Props) {
  const b = state.battle!;
  const cfg = state.config;
  const [selected, setSelected] = useState<string | null>(null);
  const [anim, setAnim] = useState<Anim | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);

  useEffect(() => {
    setSelected(null);
    setHovered(null);
  }, [b.current, b.turnCount]);

  // 選択中を優先し、未選択ならマウスホバー中の自駒をプレビュー（PC）
  const previewUid = selected ?? hovered;
  const preview = useMemo(
    () => (previewUid ? evaluateMove(b, previewUid, cfg) : null),
    [b, previewUid, cfg],
  );
  const passRequired = !readOnly && mustPass(state);

  // 移動アニメーション：1マスずつ進め、終了後に MOVE を確定して手番を渡す
  useEffect(() => {
    if (!anim) return;
    if (anim.step >= anim.route.length - 1) {
      const t = window.setTimeout(() => {
        dispatch({ type: 'MOVE', player: b.current, uid: anim.uid });
        setAnim(null);
      }, UI_TIMING.moveStepMs);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => setAnim({ ...anim, step: anim.step + 1 }), UI_TIMING.moveStepMs);
    return () => window.clearTimeout(t);
  }, [anim, b.current, dispatch]);

  const piecePos = (p: MonsterPiece): Coord => {
    if (!anim) return p.pos;
    if (p.uid === anim.uid) return anim.step < 0 ? p.pos : anim.route[anim.step];
    if (p.uid === anim.swapUid && anim.step >= anim.route.length - 1) return anim.from;
    return p.pos;
  };

  const renderCell = (x: number, y: number) => {
    const here = { x, y };
    const nodes = [];
    for (const owner of ['P1', 'P2'] as const) {
      if (sameCoord(b.flags[owner], here)) nodes.push(<Flag key={`f${owner}`} owner={owner} />);
    }
    // 移動中の駒は最前面に描く
    const ps = b.pieces.filter((p) => sameCoord(piecePos(p), here)).sort((p, q) => Number(p.uid === anim?.uid) - Number(q.uid === anim?.uid));
    for (const p of ps) {
      nodes.push(
        <div key={p.uid} className={`piece-wrap ${p.uid === anim?.uid ? 'is-moving' : ''}`}>
          <Monster defId={p.defId} owner={p.owner} showCard stunned={p.stunTurns > 0} selected={p.uid === selected} />
        </div>,
      );
    }
    return nodes;
  };

  const routeIndex = (x: number, y: number) =>
    preview && !anim ? preview.route.findIndex((c) => sameCoord(c, { x, y })) : -1;

  const cellClass = (x: number, y: number) => {
    const cls: string[] = [];
    const i = routeIndex(x, y);
    if (i >= 0 && preview) {
      cls.push('is-route');
      if (i === preview.route.length - 1) cls.push(preview.legal ? 'is-landing' : 'is-landing-bad');
    }
    if (preview?.blockedAt && sameCoord(preview.blockedAt, { x, y }) && !anim) cls.push('is-blocked');
    const lm = b.lastMove;
    if (!anim && lm?.route && sameCoord(lm.route[lm.route.length - 1], { x, y })) cls.push('is-last');
    if (!readOnly && !anim) {
      const p = b.pieces.find((q) => sameCoord(q.pos, { x, y }));
      if (p && p.owner === b.current) cls.push('is-own');
    }
    return cls.join(' ');
  };

  const onCell = (x: number, y: number) => {
    if (readOnly || anim) return;
    const p = b.pieces.find((q) => sameCoord(q.pos, { x, y }));
    if (p && p.owner === b.current) setSelected(p.uid === selected ? null : p.uid);
  };

  const onHover = (cell: Coord | null) => {
    if (readOnly || anim) return;
    const p = cell ? b.pieces.find((q) => sameCoord(q.pos, cell)) : null;
    setHovered(p && p.owner === b.current ? p.uid : null);
  };

  const confirmMove = () => {
    if (!selected || !preview?.legal) return;
    const piece = b.pieces.find((p) => p.uid === selected)!;
    setAnim({ uid: selected, route: preview.route, step: -1, swapUid: preview.swapWith?.uid, from: piece.pos });
  };

  // PC向けキーボード操作：1〜5=ランクで自駒を選択 / Enter=移動・パス / Esc=キャンセル
  useEffect(() => {
    if (readOnly) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || anim) return;
      if (/^[1-9]$/.test(e.key)) {
        const p = b.pieces.find((q) => q.owner === b.current && getMonster(q.defId).rank === Number(e.key));
        if (p) setSelected(p.uid);
      } else if (e.key === 'Escape') {
        setSelected(null);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (passRequired) dispatch({ type: 'PASS', player: b.current });
        else confirmMove();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const selPiece = previewUid ? b.pieces.find((p) => p.uid === previewUid) : null;
  const outcomeText = preview?.legal
    ? preview.outcome === 'swap'
      ? `敵「${getMonster(preview.swapWith!.defId).name}」と位置交換（相手は次ターン行動不可）`
      : preview.outcome === 'win'
        ? '敵の旗を奪取して勝利！'
        : '空きマスへ移動'
    : preview?.reason
      ? BLOCK_REASON_TEXT[preview.reason]
      : '';

  return (
    <div className="phase phase--battle">
      {!readOnly && (
        <header className="phase__header">
          <h2>
            バトル <PlayerTag player={b.current} /> の手番
          </h2>
          <p className="phase__sub">
            {b.turnCount}/{cfg.maxBattleTurns}手
            {isFlagProtected(b, cfg) && '・両者の初手が終わるまで旗は取れません'}
            {b.lastMove?.pass && `・${b.lastMove.player}はパスしました`}
          </p>
        </header>
      )}
      <div className="phase__body pc-3col">
        {readOnly && <TeamPanel player="P1" team={state.teams.P1} />}
        {!readOnly && (
          <aside className="side side--left">
            <PieceList state={state} owner="P1" selected={selected} onSelect={setSelected} />
          </aside>
        )}
        <div className="phase__center">
          <Board
            size={cfg.boardSize}
            renderCell={renderCell}
            cellClass={cellClass}
            onCellClick={readOnly ? undefined : onCell}
            onCellHover={readOnly ? undefined : onHover}
            cellBadge={(x, y) => {
              const i = routeIndex(x, y);
              return i >= 0 ? i + 1 : null;
            }}
          />
        </div>
        {readOnly && <TeamPanel player="P2" team={state.teams.P2} />}
        {!readOnly && (
          <aside className="side side--right">
            <div className="panel">
              {passRequired ? (
                <>
                  <p>
                    <PlayerTag player={b.current} /> は動かせるモンスターがありません。手番をパスします。
                  </p>
                  <button className="btn btn--primary" onClick={() => dispatch({ type: 'PASS', player: b.current })}>
                    パス <kbd>Enter</kbd>
                  </button>
                </>
              ) : selPiece ? (
                <>
                  <p>
                    <strong>{getMonster(selPiece.defId).name}</strong>（R{getMonster(selPiece.defId).rank}・
                    {describePattern(getMonster(selPiece.defId).path)}）
                  </p>
                  <p className={preview?.legal ? 'ok' : 'ng'}>{outcomeText}</p>
                  {selected ? (
                    <div className="answer__actions">
                      <button className="btn" onClick={() => setSelected(null)} disabled={!!anim}>キャンセル <kbd>Esc</kbd></button>
                      <button className="btn btn--primary" onClick={confirmMove} disabled={!preview?.legal || !!anim}>
                        移動する <kbd>Enter</kbd>
                      </button>
                    </div>
                  ) : (
                    <p className="muted">クリックで選択</p>
                  )}
                </>
              ) : (
                <p>動かす自分のモンスターにマウスを乗せると経路と着地点をプレビュー、クリックで選択します。</p>
              )}
              <p className="muted">キーボード：1〜5＝ランクで選択 / Enter＝移動 / Esc＝キャンセル</p>
            </div>
            <PieceList state={state} owner="P2" selected={selected} onSelect={setSelected} />
          </aside>
        )}
      </div>
    </div>
  );
}

/** バトル中の自軍一覧（PCの左右サイドバー）。手番側はクリックで選択できる */
function PieceList({
  state,
  owner,
  selected,
  onSelect,
}: {
  state: GameState;
  owner: 'P1' | 'P2';
  selected: string | null;
  onSelect: (uid: string) => void;
}) {
  const b = state.battle!;
  const mine = b.pieces
    .filter((p) => p.owner === owner)
    .sort((p, q) => getMonster(p.defId).rank - getMonster(q.defId).rank);
  const active = b.current === owner;
  return (
    <section className={`team-panel team-panel--${owner.toLowerCase()} ${active ? 'is-active' : ''}`}>
      <h3 className="team-panel__title">
        <PlayerTag player={owner} /> {active ? '手番' : '待機中'}
      </h3>
      <ul className="team-panel__list">
        {mine.map((p) => {
          const ev = active ? evaluateMove(b, p.uid, state.config) : null;
          const def = getMonster(p.defId);
          return (
            <li
              key={p.uid}
              className={`team-panel__item ${active ? 'is-clickable' : ''} ${selected === p.uid ? 'is-selected' : ''}`}
              onClick={active ? () => onSelect(p.uid) : undefined}
            >
              <Monster defId={p.defId} owner={owner} variant="panel" showCard stunned={p.stunTurns > 0} />
              <div className="team-panel__meta">
                <strong>
                  {active && <kbd>{def.rank}</kbd>} {def.name}
                </strong>
                <span>R{def.rank}・{describePattern(def.path)}</span>
                {p.stunTurns > 0 && <span className="ng">行動不可</span>}
                {ev && !ev.legal && p.stunTurns === 0 && <span className="muted">移動不可</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
