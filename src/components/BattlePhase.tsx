import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Action, Coord, GameState, MonsterPiece, PlayerId } from '../types/game';
import { getMonster } from '../data/monsters';
import { UI_TIMING } from '../data/gameConfig';
import { BLOCK_REASON_TEXT, evaluateMove, flagAuraRadius, isFlagProtected, legalMoves, torusDistance, type MoveEvaluation } from '../engine/collision';
import { mustPass } from '../engine/battle';
import { sameCoord } from '../engine/movement';
import { Board } from './Board';
import { Flag } from './Flag';
import { FlipContext, Monster } from './Monster';
import { useMatchInfo } from '../hooks/useMatch';
import { BoardBanner, Hud, KeyHint, PLAYER_NAME, PlayerTag, Roster, Stage } from './common';
import { useLayout } from './ScaledViewport';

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
  /** 経路の途中で拾う味方と、拾う位置（経路の何歩目か） */
  pickupUid?: string;
  pickupStep?: number;
  /** 交換される敵が背負っている魔獣 */
  swapRiderUid?: string;
  from: Coord;
  /** 相手（CPU・オンライン）の手を再生中 */
  remote?: boolean;
  /** 確定を送信済み（オンラインでサーバーの確定待ち） */
  done?: boolean;
}

interface MoveOption {
  uid: string;
  ev: MoveEvaluation;
  /** 背負いの組で、どちらの動きか */
  kind: 'single' | 'carrying' | 'dismount';
}

export function BattlePhase({ state, dispatch, readOnly = false, overlay }: Props) {
  const b = state.battle!;
  const cfg = state.config;
  const [selected, setSelected] = useState<string | null>(null);
  const [anim, setAnim] = useState<Anim | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [inspect, setInspect] = useState<string[]>([]);
  const match = useMatchInfo();
  // この画面で今操作できるか（CPU・相手の手番や再生中は不可）
  const canAct = !readOnly && match.controls.includes(b.current) && !match.incoming;
  const flip = match.viewer === 'P2';
  // スマホ（縦画面）：盤の上に動きカードを出さず、下に手札5枚。相手の一覧は出さない（相手の魔獣はタップで確認）
  const handMode = useLayout() === 'tall' && !readOnly;
  const handOwner: PlayerId = match.mode.kind === 'watch' || !match.viewer ? b.current : match.viewer;

  useEffect(() => {
    setSelected(null);
    setHovered(null);
    setAnim(null);
  }, [b.current, b.turnCount, match.rejectTick]);

  // 確定待ちのまま戻ってこない（通信の取りこぼし）ときは仮表示を戻す
  useEffect(() => {
    if (!anim?.done) return;
    const t = window.setTimeout(() => setAnim(null), 5000);
    return () => window.clearTimeout(t);
  }, [anim?.done]);

  const pieceOf = (uid: string | null | undefined) => (uid ? b.pieces.find((p) => p.uid === uid) ?? null : null);
  const name = (uid?: string | null) => {
    const p = pieceOf(uid);
    return p ? getMonster(p.defId).name : '';
  };

  // 手番側で今動ける駒（足元を光らせる）
  const movable = useMemo(() => (!canAct ? new Set<string>() : new Set(legalMoves(b, b.current, cfg))), [b, cfg, canAct]);

  // 選択中を優先し、未選択ならマウスホバー中の自駒をプレビュー
  const previewUid = selected ?? hovered;
  const selPiece = pieceOf(previewUid);
  // 背負いの組なら、もう一方（背負ったまま進む／降りる）も行き先として出す
  const options = useMemo<MoveOption[]>(() => {
    if (!selPiece) return [];
    const kindOf = (p: MonsterPiece): MoveOption['kind'] => (p.carrying ? 'carrying' : p.ridingOn ? 'dismount' : 'single');
    const list: MoveOption[] = [{ uid: selPiece.uid, ev: evaluateMove(b, selPiece.uid, cfg), kind: kindOf(selPiece) }];
    const partner = pieceOf(selPiece.carrying ?? selPiece.ridingOn);
    if (partner) list.push({ uid: partner.uid, ev: evaluateMove(b, partner.uid, cfg), kind: kindOf(partner) });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b, cfg, selPiece?.uid]);
  const primary = options[0] ?? null;
  const alt = options[1] && options[1].ev.legal ? options[1] : null;
  const passRequired = !readOnly && mustPass(state);
  const isLocal = match.mode.kind === 'local';

  // 移動アニメーション：1マスずつ進め、終了後に MOVE を確定して手番を渡す
  useEffect(() => {
    if (!anim || anim.done) return;
    if (anim.step >= anim.route.length - 1) {
      const t = window.setTimeout(() => {
        if (anim.remote) {
          match.onIncomingDone();
          setAnim(null);
          return;
        }
        // 同じPC・CPU戦はその場で確定。オンラインは確定が戻るまで最後の位置で待つ
        if (dispatch({ type: 'MOVE', player: b.current, uid: anim.uid })) setAnim({ ...anim, done: true });
        else setAnim(null);
      }, UI_TIMING.moveStepMs);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => setAnim({ ...anim, step: anim.step + 1 }), UI_TIMING.moveStepMs);
    return () => window.clearTimeout(t);
  }, [anim, b.current, dispatch, match]);

  // 相手の手：盤上で1マスずつ動かしてから確定する
  useEffect(() => {
    const a = match.incoming;
    if (!a || a.type !== 'MOVE') return;
    const ev = evaluateMove(b, a.uid, cfg);
    const piece = pieceOf(a.uid);
    if (!ev.legal || !piece) {
      match.onIncomingDone();
      return;
    }
    setSelected(null);
    setAnim({ uid: a.uid, route: ev.route, step: -1, swapUid: ev.swapWith?.uid, swapRiderUid: ev.swapWith?.carrying ?? undefined, riderUid: ev.rider?.uid, pickupUid: ev.pickup?.uid, pickupStep: ev.pickup ? ev.route.findIndex((c) => sameCoord(c, ev.pickup!.pos)) : undefined, from: piece.pos, remote: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.incoming]);

  const piecePos = (p: MonsterPiece): Coord => {
    if (!anim) return p.pos;
    if (p.uid === anim.uid || p.uid === anim.riderUid) return anim.step < 0 ? p.pos : anim.route[anim.step];
    // 通り道の味方：通過した瞬間から背負われて一緒に進む
    if (p.uid === anim.pickupUid && anim.pickupStep !== undefined && anim.step >= anim.pickupStep) return anim.route[anim.step];
    if ((p.uid === anim.swapUid || p.uid === anim.swapRiderUid) && anim.step >= anim.route.length - 1) return anim.from;
    return p.pos;
  };

  const startMove = (opt: MoveOption | null) => {
    if (!opt || !opt.ev.legal || anim || !canAct) return;
    const piece = pieceOf(opt.uid)!;
    setAnim({
      uid: opt.uid,
      route: opt.ev.route,
      step: -1,
      swapUid: opt.ev.swapWith?.uid,
      swapRiderUid: opt.ev.swapWith?.carrying ?? undefined,
      riderUid: opt.ev.rider?.uid,
      pickupUid: opt.ev.pickup?.uid,
      pickupStep: opt.ev.pickup ? opt.ev.route.findIndex((c) => sameCoord(c, opt.ev.pickup!.pos)) : undefined,
      from: piece.pos,
    });
  };

  const ownAt = (c: Coord) =>
    b.pieces.filter((q) => sameCoord(q.pos, c) && q.owner === b.current).sort((p, q) => Number(!!p.ridingOn) - Number(!!q.ridingOn));

  const renderCell = (x: number, y: number) => {
    const here = { x, y };
    const nodes = [];
    for (const owner of ['P1', 'P2'] as const) {
      if (sameCoord(b.flags[owner], here)) nodes.push(<Flag key={`f${owner}`} owner={owner} />);
    }
    // 背負われている魔獣は下の魔獣の上（後ろ）に小さく描く。移動中の駒は最前面
    const ps = b.pieces
      .filter((p) => sameCoord(piecePos(p), here))
      .sort(
        (p, q) =>
          Number(!!p.ridingOn || p.uid === anim?.pickupUid) - Number(!!q.ridingOn || q.uid === anim?.pickupUid) ||
          Number(p.uid === anim?.uid) - Number(q.uid === anim?.uid),
      );
    const stacked = ps.length > 1;
    for (const p of ps) {
      const isRider =
        stacked && ((!!p.ridingOn && ps.some((q) => q.uid === p.ridingOn)) || (p.uid === anim?.pickupUid && ps.some((q) => q.uid === anim.uid)));
      const mine = canAct && !anim && p.owner === b.current;
      const cls = [
        'piece-wrap',
        p.uid === anim?.uid && 'is-moving',
        isRider && 'is-rider',
        stacked && !isRider && 'is-carrier',
        mine && (movable.has(p.uid) ? 'is-movable' : 'is-immobile'),
      ]
        .filter(Boolean)
        .join(' ');
      nodes.push(
        <div key={p.uid} className={cls}>
          <Monster
            defId={p.defId}
            owner={p.owner}
            showCard={!anim && (handMode ? inspect.includes(p.uid) && p.owner !== handOwner : options.some((o) => o.uid === p.uid) || inspect.includes(p.uid))}
            stunned={p.stunTurns > 0}
            selected={options.some((o) => o.uid === p.uid) && !!selected}
          />
        </div>,
      );
    }
    return nodes;
  };

  const routeIndexOf = (opt: MoveOption | null, c: Coord) => (opt && !anim ? opt.ev.route.findIndex((r) => sameCoord(r, c)) : -1);

  // 長期戦ルール：旗の守りが崩れた範囲（着地すれば勝ち）
  const auraR = flagAuraRadius(b.turnCount, cfg);
  const auraNext = cfg.flagAuraTurn === null ? null : b.turnCount < cfg.flagAuraTurn ? cfg.flagAuraTurn : cfg.flagAuraTurn + auraR * cfg.flagAuraStep;

  const cellClass = (x: number, y: number) => {
    const here = { x, y };
    const cls: string[] = [];
    if (auraR > 0) {
      for (const owner of ['P1', 'P2'] as const) {
        const d = torusDistance(here, b.flags[owner], cfg.boardSize);
        if (d >= 1 && d <= auraR) cls.push('is-aura', `is-aura-${owner.toLowerCase()}`);
      }
    }
    const i = routeIndexOf(primary, here);
    if (i >= 0 && primary) {
      cls.push('is-route');
      if (i === primary.ev.route.length - 1) cls.push(primary.ev.legal ? 'is-landing' : 'is-landing-bad');
    }
    const j = routeIndexOf(alt, here);
    if (j >= 0 && alt) {
      cls.push('is-route-alt');
      if (j === alt.ev.route.length - 1) cls.push('is-landing-alt');
    }
    if (primary?.ev.blockedAt && sameCoord(primary.ev.blockedAt, here) && !anim) cls.push('is-blocked');
    if (!anim && [primary, alt].some((o) => o?.ev.legal && o.ev.pickup && sameCoord(o.ev.pickup.pos, here))) cls.push('is-pickup');
    const lm = b.lastMove;
    if (!anim && lm?.route && sameCoord(lm.route[lm.route.length - 1], here)) cls.push('is-last');
    if (canAct && !anim && ownAt(here).length > 0) cls.push('is-own');
    if (selected && !anim) {
      const target = options.find((o) => o.ev.legal && sameCoord(o.ev.route[o.ev.route.length - 1], here));
      if (target) cls.push('is-target');
    }
    return cls.join(' ');
  };

  const cellBadge = (x: number, y: number) => {
    const here = { x, y };
    const i = routeIndexOf(primary, here);
    if (i >= 0) return i + 1;
    const j = routeIndexOf(alt, here);
    return j >= 0 ? <span className="alt">{j + 1}</span> : null;
  };

  // クリック：光っている着地点ならその動きを実行。自分の駒なら選択（もう一度押すと解除）
  const onCell = (x: number, y: number) => {
    const here = { x, y };
    // スマホ：相手の魔獣をタップすると、その動きカードを盤上に出す（もう一度で消す）
    if (handMode && !anim) {
      const foes = b.pieces.filter((q) => sameCoord(q.pos, here) && q.owner !== handOwner).map((q) => q.uid);
      const isTarget = !!selected && options.some((o) => o.ev.legal && sameCoord(o.ev.route[o.ev.route.length - 1], here));
      if (foes.length && !isTarget) {
        setInspect((cur) => (cur.some((u) => foes.includes(u)) ? [] : foes));
        return;
      }
      setInspect([]);
    }
    if (!canAct || anim) return;
    if (selected) {
      const target = options.find((o) => o.ev.legal && sameCoord(o.ev.route[o.ev.route.length - 1], here));
      if (target) {
        startMove(target);
        return;
      }
    }
    const own = ownAt(here);
    if (own.length === 0) {
      setSelected(null);
      return;
    }
    const inSelection = own.some((q) => options.some((o) => o.uid === q.uid)) && !!selected;
    setSelected(inSelection ? null : own[0].uid);
  };

  const onHover = (cell: Coord | null) => {
    // 動きカードはカーソルを乗せた魔獣だけに出す（相手の魔獣も確認できる）
    if (!handMode) setInspect(cell && !anim ? b.pieces.filter((q) => sameCoord(q.pos, cell)).map((q) => q.uid) : []);
    if (!canAct || anim) return;
    const own = cell ? ownAt(cell) : [];
    setHovered(own.length ? own[0].uid : null);
  };

  // キーボード：1〜5=ランクで自駒を選択 / Enter=進軍（背負いの組は先に表示した動き）・パス / Esc=やめる
  useEffect(() => {
    if (!canAct) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || anim) return;
      if (/^[1-9]$/.test(e.key)) {
        const p = b.pieces.find((q) => q.owner === b.current && getMonster(q.defId).rank === Number(e.key));
        if (p) setSelected(p.uid);
      } else if (e.key === 'Escape') {
        setSelected(null);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (passRequired && isLocal) dispatch({ type: 'PASS', player: b.current });
        else if (selected) startMove(primary?.ev.legal ? primary : alt);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // 選んだ魔獣が動けないときだけ、理由を盤の下に短く出す
  const blockedText = selected && primary && !primary.ev.legal && !alt ? (primary.ev.reason ? BLOCK_REASON_TEXT[primary.ev.reason] : '動けない') : null;

  const rosterFor = (owner: 'P1' | 'P2', hand = false) => {
    const active = canAct && b.current === owner && !anim;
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
          dim: !!ev && !ev.legal && !(p.carrying && movable.has(p.carrying)) && !(p.ridingOn && movable.has(p.ridingOn)),
          selected: selected === p.uid,
          onClick: active ? () => setSelected(p.uid === selected ? null : p.uid) : undefined,
          keyHint: active ? String(getMonster(p.defId).rank) : undefined,
        };
      });
    if (hand) return <Roster player={owner} entries={entries} className="roster--hand" title={`${PLAYER_NAME[owner]}の手札${owner === b.current ? '・手番' : ''}`} />;
    return <Roster player={owner} entries={entries} title={owner === b.current && !readOnly ? `${PLAYER_NAME[owner]}の魔獣・手番` : undefined} />;
  };

  const protectedFlag = isFlagProtected(b, cfg);
  const turnWho = match.labelOf(b.current) === 'CPU' && !canAct && !readOnly ? 'CPUが考え中…' : match.labelOf(b.current) === '相手' ? '相手が考え中…' : match.labelOf(b.current);
  let boardOverlay: ReactNode = overlay;
  if (!overlay && passRequired && canAct) {
    boardOverlay = isLocal ? (
      <BoardBanner at="clear">
        <h2 className="bb-title">動かせる魔獣がいない</h2>
        <button className="btn btn--primary btn--large" onClick={() => dispatch({ type: 'PASS', player: b.current })}>
          パス <KeyHint k="Enter" />
        </button>
      </BoardBanner>
    ) : (
      <div className="board-chip">動かせる魔獣がいないためパス</div>
    );
  } else if (!overlay && blockedText) {
    boardOverlay = <div className="board-chip board-chip--bad">{blockedText}</div>;
  }
  const lastNote = b.lastMove?.pass
    ? `${b.lastMove.player} はパスした`
    : b.lastMove?.outcome === 'swap'
      ? '前の手で位置交換が起きた'
      : null;

  return (
    <FlipContext.Provider value={flip}>
    <Stage
      phase={readOnly ? 'result' : 'battle'}
      hud={
        <Hud
          teams={state.teams}
          active={readOnly ? null : b.current}
          title={<>TURN {Math.min(b.turnCount + (readOnly ? 0 : 1), cfg.maxBattleTurns)}<span className="hud__count">/ {cfg.maxBattleTurns}</span></>}
          sub={readOnly ? '対局終了' : <><PlayerTag player={b.current} /> の手番{turnWho && <span className="hud__who">（{turnWho}）</span>}</>}
        >
          {!readOnly && protectedFlag && <div className="hud__note">両者の初手が終わるまで旗は奪えない</div>}
          {!readOnly && !protectedFlag && auraR > 0 && (
            <div className="hud__note hud__note--aura">旗の守りが崩れた：旗の周り{auraR}マスに着地でも勝ち</div>
          )}
          {!readOnly && !protectedFlag && auraR === 0 && auraNext !== null && auraNext - b.turnCount <= 6 && (
            <div className="hud__note hud__note--aura">あと{auraNext - b.turnCount}手で旗の守りが崩れる</div>
          )}
          {!readOnly && !protectedFlag && auraR === 0 && !(auraNext !== null && auraNext - b.turnCount <= 6) && lastNote && <div className="hud__note">{lastNote}</div>}
        </Hud>
      }
      className={handMode ? 'stage--hand' : ''}
      left={handMode ? rosterFor(handOwner, true) : rosterFor('P1')}
      right={handMode ? undefined : rosterFor('P2')}
    >
      <Board
        size={cfg.boardSize}
        renderCell={renderCell}
        cellClass={cellClass}
        onCellClick={readOnly ? undefined : onCell}
        onCellContextMenu={readOnly ? undefined : () => setSelected(null)}
        onCellHover={onHover}
        cellBadge={cellBadge}
        overlay={boardOverlay}
        flip={flip}
      />
    </Stage>
    </FlipContext.Provider>
  );
}
