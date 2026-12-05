import type { BattleState, GameState, LastMove, MonsterPiece, PlayerId } from '../types/game';
import { evaluateMove, roadPickupTargets, hasLegalMove, BLOCK_REASON_TEXT } from './collision';
import { GameError, otherPlayer } from './errors';
import { checkDraw, positionKey } from './victory';

/** 配置の一斉公開後にバトルを開始 */
export function initBattle(state: GameState): GameState {
  const pl = state.placement;
  if (state.phase !== 'placement' || !pl || pl.stage !== 'reveal') throw new GameError('配置が確定していません');
  const pieces: MonsterPiece[] = [];
  for (const owner of ['P1', 'P2'] as PlayerId[]) {
    for (const [defId, pos] of Object.entries(pl.drafts[owner].monsters)) {
      if (!pos) throw new GameError('未配置のモンスターがあります');
      pieces.push({ uid: `${owner}:${defId}`, defId, owner, pos: { ...pos }, stunTurns: 0 });
    }
  }
  const battle: BattleState = {
    pieces,
    flags: { P1: { ...pl.drafts.P1.flag! }, P2: { ...pl.drafts.P2.flag! } },
    current: state.config.battleFirstPlayer,
    turnCount: 0,
    turnsTaken: { P1: 0, P2: 0 },
    history: {},
    lastMove: null,
  };
  battle.history[positionKey(battle)] = 1;
  return { ...state, phase: 'battle', battle };
}

function requireBattle(state: GameState, player: PlayerId): BattleState {
  const b = state.battle;
  if (state.phase !== 'battle' || !b) throw new GameError('バトルフェーズではありません');
  if (b.current !== player) throw new GameError('手番ではありません');
  return b;
}

/** 手番終了処理：自軍の行動制限を1減らし、手番交代・局面記録・引き分け判定 */
function endTurn(state: GameState, battle: BattleState, player: PlayerId, lastMove: LastMove): GameState {
  const pieces = battle.pieces.map((p) =>
    p.owner === player && p.stunTurns > 0 && p.uid !== lastMove.swappedUid ? { ...p, stunTurns: p.stunTurns - 1 } : p,
  );
  const next: BattleState = {
    ...battle,
    pieces,
    current: otherPlayer(player),
    turnCount: battle.turnCount + 1,
    turnsTaken: { ...battle.turnsTaken, [player]: battle.turnsTaken[player] + 1 },
    lastMove,
  };
  const key = positionKey(next);
  next.history = { ...battle.history, [key]: (battle.history[key] ?? 0) + 1 };

  const draw = checkDraw(next, state.config);
  if (draw) return { ...state, battle: next, phase: 'result', result: draw };
  return { ...state, battle: next };
}

function removeDefeated(pieces: MonsterPiece[], defeated: MonsterPiece, retreat: MonsterPiece['pos']): MonsterPiece[] {
  return pieces.filter(p => p.uid !== defeated.uid).map(p =>
    p.ridingOn === defeated.uid ? { ...p, ridingOn: null, pos: retreat }
      : p.carrying === defeated.uid ? { ...p, carrying: null } : p,
  );
}

export function applyMove(state: GameState, player: PlayerId, uid: string, pickupUid?: string): GameState {
  const battle = requireBattle(state, player);
  const ev = evaluateMove(battle, uid, state.config, player);
  if (!ev.legal) throw new GameError(ev.reason ? BLOCK_REASON_TEXT[ev.reason] : '移動できません');

  const mover = battle.pieces.find((p) => p.uid === uid)!;
  const pickup = pickupUid === undefined ? undefined
    : roadPickupTargets(battle, mover, ev, state.config).find(p => p.uid === pickupUid);
  if (pickupUid !== undefined && !pickup) throw new GameError('その味方は道端から拾えません');
  const from = mover.pos;
  const landing = ev.route[ev.route.length - 1];
  const lastMove: LastMove = { player, uid, from, route: ev.route, outcome: pickup ? 'carry' : ev.outcome };

  if (ev.roadBattle) {
    lastMove.roadBattle = ev.roadBattle;
    lastMove.defeatedUid = ev.defeated?.uid;
    if (ev.roadBattle !== 'attacker') {
      const pieces = ev.defeated ? removeDefeated(battle.pieces, ev.defeated, from) : battle.pieces;
      return endTurn(state, { ...battle, pieces }, player, lastMove);
    }
  }

  // 一緒に動く魔獣：背負っていれば上の魔獣も同じマスへ
  const moving = new Set([uid]);
  if (ev.rider) {
    moving.add(ev.rider.uid);
    lastMove.riderUid = ev.rider.uid;
  }

  let pieces = battle.pieces.map((p) => (moving.has(p.uid) ? { ...p, pos: landing } : p));

  // 降りる：背負っていた魔獣との関係を解く
  if (ev.dismount) {
    const carrierUid = mover.ridingOn!;
    pieces = pieces.map((p) =>
      p.uid === uid ? { ...p, ridingOn: null } : p.uid === carrierUid ? { ...p, carrying: null } : p,
    );
    lastMove.dismount = true;
  }

  const carried = pickup ?? ev.carryTarget;
  if (carried) {
    const t = carried.uid;
    pieces = pieces.map(p => p.uid === uid ? { ...p, carrying: t }
      : p.uid === t ? { ...p, pos: landing, ridingOn: uid } : p);
    lastMove.carriedUid = t;
  }

  if (ev.defeated) pieces = removeDefeated(pieces, ev.defeated, from);

  if (ev.swapWith) {
    // 位置交換：敵（背負っていれば2体とも）は移動元へ。所有者・移動経路は不変。次の自軍ターンのみ行動不可
    const enemy = ev.swapWith;
    const group = new Set([enemy.uid, ...(enemy.carrying ? [enemy.carrying] : [])]);
    pieces = pieces.map((p) => (group.has(p.uid) ? { ...p, pos: from, stunTurns: state.config.swapStunTurns } : p));
    lastMove.swappedUid = enemy.uid;
  }

  if (ev.outcome === 'win') {
    const finalBattle: BattleState = {
      ...battle,
      pieces,
      turnCount: battle.turnCount + 1,
      turnsTaken: { ...battle.turnsTaken, [player]: battle.turnsTaken[player] + 1 },
      lastMove,
    };
    return { ...state, battle: finalBattle, phase: 'result', result: { winner: player, reason: 'flag' } };
  }

  return endTurn(state, { ...battle, pieces }, player, lastMove);
}

/** 合法手が存在しない場合のみパスできる */
export function applyPass(state: GameState, player: PlayerId): GameState {
  const battle = requireBattle(state, player);
  if (hasLegalMove(battle, player, state.config)) throw new GameError('合法手があるためパスできません');
  return endTurn(state, battle, player, { player, uid: null, pass: true });
}

export function mustPass(state: GameState): boolean {
  const b = state.battle;
  return state.phase === 'battle' && !!b && !hasLegalMove(b, b.current, state.config);
}
