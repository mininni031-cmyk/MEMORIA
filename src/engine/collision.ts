import type { BattleState, Coord, GameConfig, MonsterPiece, MoveOutcome, PlayerId } from '../types/game';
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

export interface MoveEvaluation {
  legal: boolean;
  reason?: BlockReason;
  /** 経路（1マスずつ、最後が着地点） */
  route: Coord[];
  /** 経路上で最初に衝突したマス（pathBlocked 時） */
  blockedAt?: Coord;
  outcome?: MoveOutcome;
  /** swap の相手（2体重なっていれば下の魔獣） */
  swapWith?: MonsterPiece;
  /** carry で背負う味方（着地点） */
  carryTarget?: MonsterPiece;
  /** 経路の途中で拾って背負う味方 */
  pickup?: MonsterPiece;
  /** 終盤ルール：旗の隣への着地で勝ち */
  auraWin?: boolean;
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
  mirror = false,
): MoveEvaluation {
  const piece = battle.pieces.find((p) => p.uid === uid);
  if (!piece || piece.owner !== player) return { legal: false, reason: 'notYourPiece', route: [] };

  const def = getMonster(piece.defId);
  const path = mirror && config.allowMirror ? def.path.replace(/[LR]/g, (c) => (c === 'L' ? 'R' : 'L')) : def.path;
  const route = traceRoute(piece.pos, path, piece.owner, config.boardSize);
  const dismount = !!piece.ridingOn;
  const rider = piece.carrying ? battle.pieces.find((p) => p.uid === piece.carrying) : undefined;
  const base = { route, dismount, rider };

  if (piece.stunTurns > 0) return { ...base, legal: false, reason: 'stunned' };

  // 経路途中：敵・旗・2体目の味方があれば通過不可（飛び越え禁止）。出発マスは除く
  // 味方1体なら拾って背負ったまま進む（背負えるのは合計1体まで）
  let pickup: MonsterPiece | undefined;
  for (let i = 0; i < route.length - 1; i++) {
    const cell = route[i];
    if (sameCoord(cell, piece.pos)) continue;
    const occ = occupantAt(battle, cell);
    if (occ.kind === 'empty') continue;
    const canPick =
      config.allowCarry && config.pickupOnPath && occ.kind === 'monster' && occ.piece.owner === player && !occ.rider && !occ.piece.carrying && !piece.carrying && !pickup;
    if (canPick) {
      pickup = occ.piece;
      continue;
    }
    return { ...base, legal: false, reason: 'pathBlocked', blockedAt: cell };
  }
  const withPick = { ...base, pickup };

  const landing = route[route.length - 1];
  // 終盤：相手の旗の上下左右に着地しても勝ち
  const enemyFlag = battle.flags[player === 'P1' ? 'P2' : 'P1'];
  const n = config.boardSize;
  const ddx = Math.min(Math.abs(landing.x - enemyFlag.x), n - Math.abs(landing.x - enemyFlag.x));
  const ddy = Math.min(Math.abs(landing.y - enemyFlag.y), n - Math.abs(landing.y - enemyFlag.y));
  const radius = flagAuraRadius(battle.turnCount, config);
  const aura = ddx + ddy >= 1 && ddx + ddy <= radius;
  const auraWin = (ev: MoveEvaluation): MoveEvaluation => (aura && ev.legal ? { ...ev, outcome: 'win', auraWin: true } : ev);
  if (sameCoord(landing, piece.pos)) return auraWin({ ...withPick, legal: true, outcome: 'move' });
  const occ = occupantAt(battle, landing);
  if (occ.kind === 'empty') return auraWin({ ...withPick, legal: true, outcome: 'move' });

  if (occ.kind === 'monster') {
    if (occ.piece.owner === player) {
      // 味方：背負いルールが有効で、自分が誰も背負っておらず、相手が1体だけなら背負う
      const canCarry = config.allowCarry && !piece.carrying && !pickup && !occ.rider && !occ.piece.carrying;
      if (canCarry) return auraWin({ ...withPick, legal: true, outcome: 'carry', carryTarget: occ.piece });
      return { ...withPick, legal: false, reason: 'ownMonster', blockedAt: landing };
    }
    if (dismount) return { ...withPick, legal: false, reason: 'dismountSwap', blockedAt: landing };
    return auraWin({ ...withPick, legal: true, outcome: 'swap', swapWith: occ.piece });
  }

  // 旗
  if (occ.owner === player) return { ...withPick, legal: false, reason: 'ownFlag', blockedAt: landing };
  if (isFlagProtected(battle, config)) return { ...withPick, legal: false, reason: 'flagProtected', blockedAt: landing };
  return { ...withPick, legal: true, outcome: 'win' };
}

/**
 * 旗の守りが崩れる範囲（マス数）。flagAuraTurn 手目から1マス、以後 flagAuraStep 手ごとに1マスずつ広がる。
 * この範囲（旗からの距離）に着地しても旗を奪ったことになる。
 */
export function flagAuraRadius(turnCount: number, config: GameConfig): number {
  if (config.flagAuraTurn === null || turnCount < config.flagAuraTurn) return 0;
  return 1 + Math.floor((turnCount - config.flagAuraTurn) / config.flagAuraStep);
}

/** 盤の端がつながった状態での距離 */
export function torusDistance(a: { x: number; y: number }, b: { x: number; y: number }, n: number): number {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.min(dx, n - dx) + Math.min(dy, n - dy);
}

export function legalMoves(battle: BattleState, player: PlayerId, config: GameConfig): string[] {
  return battle.pieces
    .filter(
      (p) =>
        p.owner === player &&
        (evaluateMove(battle, p.uid, config, player).legal || (config.allowMirror && evaluateMove(battle, p.uid, config, player, true).legal)),
    )
    .map((p) => p.uid);
}

/** 指せる手の一覧（左右反転を含む）。左右対称の動き（直進）は反転しても同じなので1つにまとめる */
export function legalActions(battle: BattleState, player: PlayerId, config: GameConfig): { uid: string; mirror: boolean }[] {
  const out: { uid: string; mirror: boolean }[] = [];
  for (const p of battle.pieces) {
    if (p.owner !== player) continue;
    if (evaluateMove(battle, p.uid, config, player).legal) out.push({ uid: p.uid, mirror: false });
    const sym = !/[LR]/.test(getMonster(p.defId).path);
    if (config.allowMirror && !sym && evaluateMove(battle, p.uid, config, player, true).legal) out.push({ uid: p.uid, mirror: true });
  }
  return out;
}

export function hasLegalMove(battle: BattleState, player: PlayerId, config: GameConfig): boolean {
  return legalMoves(battle, player, config).length > 0;
}

export const BLOCK_REASON_TEXT: Record<BlockReason, string> = {
  notYourPiece: '自分のモンスターではありません',
  stunned: '位置交換されたため、このターンは動けません',
  pathBlocked: '経路の途中に敵・旗、または2体目の味方がいます',
  ownMonster: '着地点に味方がいます（背負えるのは1体まで）',
  ownFlag: '着地点に自分の旗があります',
  flagProtected: '両者の最初の手番が終わるまで旗は取れません',
  dismountSwap: '降りるときは敵と入れ替われません',
};
