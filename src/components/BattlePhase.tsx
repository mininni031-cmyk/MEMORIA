import { useEffect, useMemo, useState, type ReactNode } from 'react';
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
import { Hud, KeyHint, PlayerTag, Roster, Stage, Tablet, roman } from './common';

interface Props {
  state: GameState;
  dispatch: (a: Action) => boolean;
  /** 結果画面での読み取り専用表示 */
  readOnly?: boolean;
  /** 盤上に重ねる表示（結果画面のバナーなど） */
  overlay?: ReactNode;
}

interface Anim {
  uid: string;
  route: Coord[];
  step: number; // -1 = 移動元
  swapUid?: string;
  /** 一緒に動く上の魔獣（背負っている場合） */
  riderUid?: string;
  /** 交換される敵が背負っている魔獣 */
  swapRiderUid?: string;
  from: Coord;
}

export function BattlePhase({ state, dispatch, readOnly = false, overlay }: Props) {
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
    if (p.uid === anim.uid || p.uid === anim.riderUid) return anim.step < 0 ? p.pos : anim.route[anim.step];
    if ((p.uid === anim.swapUid || p.uid === anim.swapRiderUid) && anim.step >= anim.route.length - 1) return anim.from;
    return p.pos;
  };

  const renderCell = (x: number, y: number) => {
    const here = { x, y };
    const nodes = [];
    for (const owner of ['P1', 'P2'] as const) {
      if (sameCoord(b.flags[owner], here)) nodes.push(<Flag key={`f${owner}`} owner={owner} />);
    }
    // 移動中の駒は最前面に描く
    // 背負われている魔獣は下の魔獣の上（後ろ）に小さく描く。移動中の駒は最前面
    const ps = b.pieces
      .filter((p) => sameCoord(piecePos(p), here))
      .sort((p, q) => Number(!!p.ridingOn) - Number(!!q.ridingOn) || Number(p.uid === anim?.uid) - Number(q.uid === anim?.uid));
    const stacked = ps.length > 1;
    for (const p of ps) {
      const isRider = stacked && !!p.ridingOn && ps.some((q) => q.uid === p.ridingOn);
      nodes.push(
        <div key={p.uid} className={`piece-wrap ${p.uid === anim?.uid ? 'is-moving' : ''} ${isRider ? 'is-rider' : ''} ${stacked && !isRider ? 'is-carrier' : ''}`}>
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
    // 2体重なっているマスはクリックするたびに 下の魔獣 → 上の魔獣 → 選択解除 と切り替える
    const own = b.pieces
      .filter((q) => sameCoord(q.pos, { x, y }) && q.owner === b.current)
      .sort((p, q) => Number(!!p.ridingOn) - Number(!!q.ridingOn));
    if (own.length === 0) return;
    const i = own.findIndex((q) => q.uid === selected);
    setSelected(i < 0 ? own[0].uid : i + 1 < own.length ? own[i + 1].uid : null);
  };

  const onHover = (cell: Coord | null) => {
    if (readOnly || anim) return;
    const p = cell ? b.pieces.find((q) => sameCoord(q.pos, cell)) : null;
    setHovered(p && p.owner === b.current ? p.uid : null);
  };

  const confirmMove = () => {
    if (!selected || !preview?.legal) return;
    const piece = b.pieces.find((p) => p.uid === selected)!;
    setAnim({
      uid: selected,
      route: preview.route,
      step: -1,
      swapUid: preview.swapWith?.uid,
      swapRiderUid: preview.swapWith?.carrying ?? undefined,
      riderUid: preview.rider?.uid,
      from: piece.pos,
    });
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
  const name = (uid?: string | null) => (uid ? getMonster(b.pieces.find((p) => p.uid === uid)!.defId).name : '');
  const prefix = preview?.dismount ? `「${name(selPiece?.ridingOn)}」から降りて、` : preview?.rider ? `「${preview.rider ? getMonster(preview.rider.defId).name : ''}」を背負ったまま、` : '';
  const outcomeText = preview?.legal
    ? prefix +
      (preview.outcome === 'swap'
        ? `敵「${getMonster(preview.swapWith!.defId).name}」と位置交換（相手は次ターン行動不可）`
        : preview.outcome === 'win'
          ? '敵の旗を奪取して勝利'
          : preview.outcome === 'carry'
            ? `味方「${getMonster(preview.carryTarget!.defId).name}」を背負う`
            : '空きマスへ移動')
    : preview?.reason
      ? BLOCK_REASON_TEXT[preview.reason]
      : '';

  const rosterFor = (owner: 'P1' | 'P2') => {
    const active = !readOnly && b.current === owner && !anim;
    const entries = b.pieces
      .filter((p) => p.owner === owner)
      .map((p) => {
        const ev = active ? evaluateMove(b, p.uid, cfg) : null;
        return {
          defId: p.defId,
          stunned: p.stunTurns > 0,
          note:
            p.stunTurns > 0
              ? '封印中（次の手番は動けない）'
              : ev && !ev.legal
                ? '今は動けない'
                : p.carrying
                  ? `${name(p.carrying)}を背負っている`
                  : p.ridingOn
                    ? `${name(p.ridingOn)}に背負われている`
                    : undefined,
          noteTone: p.stunTurns > 0 || (ev && !ev.legal) ? ('bad' as const) : ('info' as const),
          dim: !!ev && !ev.legal,
          selected: selected === p.uid,
          onClick: active ? () => setSelected(p.uid === selected ? null : p.uid) : undefined,
          keyHint: active ? String(getMonster(p.defId).rank) : undefined,
        };
      });
    return <Roster player={owner} entries={entries} title={owner === b.current && !readOnly ? '手番' : undefined} />;
  };

  const protectedFlag = isFlagProtected(b, cfg);
  const lastNote = b.lastMove?.pass
    ? `${b.lastMove.player} はパスした`
    : b.lastMove?.outcome === 'swap'
      ? '前の手で位置交換が起きた'
      : null;

  return (
    <Stage
      phase={readOnly ? 'result' : 'battle'}
      hud={
        <Hud
          teams={state.teams}
          active={readOnly ? null : b.current}
          title={<>TURN {Math.min(b.turnCount + (readOnly ? 0 : 1), cfg.maxBattleTurns)}<span className="hud__count">/ {cfg.maxBattleTurns}</span></>}
          sub={readOnly ? '対局終了' : <><PlayerTag player={b.current} /> の手番</>}
        >
          {!readOnly && protectedFlag && <div className="hud__note">両者の初手が終わるまで旗は奪えない</div>}
          {!readOnly && !protectedFlag && lastNote && <div className="hud__note">{lastNote}</div>}
        </Hud>
      }
      left={rosterFor('P1')}
      right={
        <>
          {!readOnly && (
            <Tablet title="号令" className="tablet--command">
              {passRequired ? (
                <>
                  <p className="tablet__lead">
                    <PlayerTag player={b.current} /> は動かせる魔獣がいない。手番をパスする。
                  </p>
                  <div className="actions">
                    <button className="btn btn--primary" onClick={() => dispatch({ type: 'PASS', player: b.current })}>
                      パス <KeyHint k="Enter" />
                    </button>
                  </div>
                </>
              ) : selPiece ? (
                <>
                  <div className="order">
                    <Monster defId={selPiece.defId} owner={selPiece.owner} variant="panel" showCard />
                    <div>
                      <strong className="order__name">{getMonster(selPiece.defId).name}</strong>
                      <span className="order__path">
                        RANK {roman(getMonster(selPiece.defId).rank)}・{describePattern(getMonster(selPiece.defId).path)}
                      </span>
                    </div>
                  </div>
                  <p className={`order__result ${preview?.legal ? 'is-ok' : 'is-ng'} ${preview?.outcome === 'win' ? 'is-win' : ''}`}>{outcomeText}</p>
                  {selected ? (
                    <div className="actions">
                      <button className="btn" onClick={() => setSelected(null)} disabled={!!anim}>
                        やめる <KeyHint k="Esc" />
                      </button>
                      <button className="btn btn--primary" onClick={confirmMove} disabled={!preview?.legal || !!anim}>
                        進軍 <KeyHint k="Enter" />
                      </button>
                    </div>
                  ) : (
                    <p className="hint">クリックで選択</p>
                  )}
                </>
              ) : (
                <p className="tablet__lead">
                  自分の魔獣にマウスを乗せると足取りと着地点が見える。クリックで選択。
                  <br />
                  味方の上に着地すると背負える。重なったマスはクリックで上下を切り替え。
                </p>
              )}
              <p className="hint">1〜5＝ランクで選択 / Enter＝進軍 / Esc＝やめる</p>
            </Tablet>
          )}
          {rosterFor('P2')}
        </>
      }
    >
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
        overlay={overlay}
      />
    </Stage>
  );
}
