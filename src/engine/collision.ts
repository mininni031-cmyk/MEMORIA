import type { BattleState, Coord, GameConfig, MonsterPiece, MoveOutcome, PlayerId, RoadBattleResult } from '../types/game';
import { getMonster } from '../data/monsters';
import { sameCoord, traceRoute } from './movement';

export type BlockReason =
  | 'notYourPiece'
  | 'stunned'
  | 'pathBlocked' // 経路途中に駒・旗
  | 'ownMonster' // 着地点に味方（背負えない）
  | 'ownFlag' // 着地点に自分の旗
  | 'flagProtected' // 初手の旗取り制限
  | 'dismountSwap'; // 降りるときは敵と入れ替われない

export type CellOccupant =
  | { kind: 'empty' }
  | { kind: 'monster'; piece: MonsterPiece; rider: MonsterPiece | null }
  | { kind: 'flag'; owner: PlayerId };

/** マスの占有状況。背負われた魔獣は下の魔獣（piece）と一緒に rider として返す */
export function occupantAt(battle: BattleState, pos: Coord): CellOccupant {
  const here = battle.pieces.filter((p) => sameCoord(p.pos, pos));
  if (here.length > 0) {
    const base = here.find((p) => !p.ridingOn) ?? here[0];
    const rider = here.find((p) => p.uid !== base.uid) ?? null;
    return { kind: 'monster', piece: base, rider };
  }
  for (const owner of ['P1', 'P2'] as PlayerId[]) {
    if (sameCoord(battle.flags[owner], pos)) return { kind: 'flag', owner };
  }
  return { kind: 'empty' };
}

export function isFlagProtected(battle: BattleState, config: GameConfig): boolean {
  return config.firstTurnFlagProtection && (battle.turnsTaken.P1 < 1 || battle.turnsTaken.P2 < 1);
}

/** 中央の横一列は道。表示とルールで同じ判定を使う。 */
export function isRoad(pos: Coord, config: GameConfig): boolean {
  return config.roadRules !== false && pos.y === Math.floor(config.boardSize / 2);
}

export interface MoveEvaluation {
  legal: boolean;
  reason?: BlockReason;
  /** 経路（1マスずつ、最後が着地点） */
  route: Coord[];
  /** 経路上で最初に衝突したマス（pathBlocked 時） */
  blockedAt?: Coord;
  outcome?: MoveOutcome;
  roadBattle?: RoadBattleResult;
  defeated?: MonsterPiece;
  /** swap の相手（2体重なっていれば下の魔獣） */
  swapWith?: MonsterPiece;
  /** carry で背負う味方 */
  carryTarget?: MonsterPiece;
  /** 背負われていた魔獣が降りる移動か */
  dismount?: boolean;
  /** 一緒に運ばれる上の魔獣 */
  rider?: MonsterPiece;
}

/** 選択したモンスターの移動を評価する（プレビュー・合法判定の両方で使用） */
export function evaluateMove(
  battle: BattleState,
  uid: string,
  config: GameConfig,
  player: PlayerId = battle.current,
): MoveEvaluation {
  const piece = battle.pieces.find((p) => p.uid === uid);
  if (!piece || piece.owner !== player) return { legal: false, reason: 'notYourPiece', route: [] };

  const def = getMonster(piece.defId);
  const route = traceRoute(piece.pos, def.path, piece.owner, config.boardSize);
  const dismount = !!piece.ridingOn;
  const rider = piece.carrying ? battle.pieces.find((p) => p.uid === piece.carrying) : undefined;
  const base = { route, dismount, rider };

  if (piece.stunTurns > 0) return { ...base, legal: false, reason: 'stunned' };

  // 経路途中：駒・旗があれば通過不可（飛び越え禁止）。出発マス（自分・背負い相手）は除く
  for (let i = 0; i < route.length - 1; i++) {
    const cell = route[i];
    if (sameCoord(cell, piece.pos)) continue;
    const occ = occupantAt(battle, cell);
    if (occ.kind !== 'empty') return { ...base, legal: false, reason: 'pathBlocked', blockedAt: cell };
  }

  const landing = route[route.length - 1];
  if (sameCoord(landing, piece.pos)) return { ...base, legal: true, outcome: 'move' };
  const occ = occupantAt(battle, landing);
  if (occ.kind === 'empty') return { ...base, legal: true, outcome: 'move' };

  if (occ.kind === 'monster') {
    if (occ.piece.owner === player) {
      // 味方：背負いルールが有効で、自分が誰も背負っておらず、相手が1体だけなら背負う
      const canCarry = config.allowCarry && !piece.carrying && !occ.rider && !occ.piece.carrying;
      if (canCarry) return { ...base, legal: true, outcome: 'carry', carryTarget: occ.piece };
      return { ...base, legal: false, reason: 'ownMonster', blockedAt: landing };
    }
    if (dismount) return { ...base, legal: false, reason: 'dismountSwap', blockedAt: landing };
    if (isRoad(landing, config)) {
      const defenderRank = getMonster(occ.piece.defId).rank;
      const roadBattle = def.rank < defenderRank ? 'attacker' : def.rank > defenderRank ? 'defender' : 'draw';
      return {
        ...base,
        legal: true,
        outcome: 'roadBattle',
        roadBattle,
        defeated: config.roadDefeat === false || roadBattle === 'draw' ? undefined
          : roadBattle === 'attacker' ? occ.piece : piece,
        swapWith: config.roadDefeat === false && roadBattle === 'attacker' ? occ.piece : undefined,
      };
    }
    return { ...base, legal: true, outcome: 'swap', swapWith: occ.piece };
  }

  // 旗
  if (occ.owner === player) return { ...base, legal: false, reason: 'ownFlag', blockedAt: landing };
  if (isFlagProtected(battle, config)) return { ...base, legal: false, reason: 'flagProtected', blockedAt: landing };
  return { ...base, legal: true, outcome: 'win' };
}

/** 道に進むとき、道の上下にいる単独の味方を1体選んで背負える。 */
export function roadPickupTargets(battle: BattleState, mover: MonsterPiece, move: MoveEvaluation, config: GameConfig): MonsterPiece[] {
  const landing = move.route.at(-1);
  if (!config.allowCarry || !move.legal || move.outcome !== 'move' || !landing ||
      mover.carrying || mover.ridingOn || !isRoad(landing, config) || occupantAt(battle, landing).kind !== 'empty') return [];
  return battle.pieces.filter(p => p.uid !== mover.uid && p.owner === mover.owner &&
    !p.carrying && !p.ridingOn && p.pos.x === landing.x && Math.abs(p.pos.y - landing.y) === 1);
}

export function legalMoves(battle: BattleState, player: PlayerId, config: GameConfig): string[] {
  return battle.pieces
    .filter((p) => p.owner === player && evaluateMove(battle, p.uid, config, player).legal)
    .map((p) => p.uid);
}

export function hasLegalMove(battle: BattleState, player: PlayerId, config: GameConfig): boolean {
  return legalMoves(battle, player, config).length > 0;
}

export const BLOCK_REASON_TEXT: Record<BlockReason, string> = {
  notYourPiece: '自分のモンスターではありません',
  stunned: '位置交換されたため、このターンは動けません',
  pathBlocked: '経路の途中に駒または旗があります',
  ownMonster: '着地点に味方がいます（背負えるのは1体まで）',
  ownFlag: '着地点に自分の旗があります',
  flagProtected: '両者の最初の手番が終わるまで旗は取れません',
  dismountSwap: '降りるときは敵と入れ替われません',
};
