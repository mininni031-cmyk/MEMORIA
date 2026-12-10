import type { Action, Coord, GameState, PlayerId } from '../types/game';
import { applyAction } from '../engine/gameState';
import { captureLanding } from '../engine/capture';
import { evaluateMove, legalActions } from '../engine/collision';
import { mustPass } from '../engine/battle';
import { otherPlayer } from '../engine/errors';
import { sameCoord } from '../engine/movement';
import { FLAG_ITEM } from '../engine/placement';

export type CpuLevel = 'normal' | 'hard';

/** CPUの強さ設定（ゲームルールではない） */
export const CPU_PARAMS: Record<CpuLevel, { captureAccuracy: number; depth: number; noise: number }> = {
  /** 草むらを覚えている確率・読みの深さ（自分の手と相手の手を合わせた手数）・評価のぶれ */
  normal: { captureAccuracy: 0.55, depth: 2, noise: 6 },
  hard: { captureAccuracy: 0.85, depth: 6, noise: 0.5 },
};

/* ---------------- 捕獲：どの草むらをタップするか ---------------- */

export function chooseCaptureCell(state: GameState, level: CpuLevel, rand: () => number = Math.random): Coord {
  const cap = state.capture!;
  const size = state.config.boardSize;
  const isMiss = (c: Coord) => cap.misses.some((m) => sameCoord(m, c));
  // 狙う魔獣：残っているうち1体（ランクは同じなので好みはランダム）
  const target = cap.remaining[Math.floor(rand() * cap.remaining.length)];
  if (target && rand() < CPU_PARAMS[level].captureAccuracy) {
    const c = captureLanding(state, target);
    if (!isMiss(c)) return c;
  }
  // 覚えていない：中央付近（着地しやすい）から外れ以外をランダムに
  const cells: Coord[] = [];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!isMiss({ x, y })) cells.push({ x, y });
  const center = (size - 1) / 2;
  const weight = (c: Coord) => 1 / (1 + Math.abs(c.x - center) + Math.abs(c.y - center));
  const total = cells.reduce((s, c) => s + weight(c), 0);
  let r = rand() * total;
  for (const c of cells) {
    r -= weight(c);
    if (r <= 0) return c;
  }
  return cells[cells.length - 1];
}

/* ---------------- 布陣：旗は端寄り、魔獣は前列中心 ---------------- */

export function choosePlacement(state: GameState, player: PlayerId, rand: () => number = Math.random): { item: string; pos: Coord }[] {
  const cfg = state.config;
  const rows = cfg.placementRows[player];
  // 後列（自陣の奥）と前列
  const back = player === 'P1' ? Math.max(...rows) : Math.min(...rows);
  const front = rows.find((r) => r !== back) ?? back;
  const xs = [...Array(cfg.boardSize).keys()];
  const shuffled = <T,>(a: T[]) => a.map((v) => [rand(), v] as const).sort((p, q) => p[0] - q[0]).map(([, v]) => v);
  const flagX = Math.floor(rand() * cfg.boardSize);
  const out: { item: string; pos: Coord }[] = [{ item: FLAG_ITEM, pos: { x: flagX, y: back } }];
  const used = new Set([`${flagX},${back}`]);
  const team = state.teams[player];
  // 旗の両隣（盤はつながっている）に1体ずつ護衛、残りは前列へ
  const guards = [(flagX + 1) % cfg.boardSize, (flagX + cfg.boardSize - 1) % cfg.boardSize];
  const cells: Coord[] = [...guards.map((x) => ({ x, y: back })), ...shuffled(xs).map((x) => ({ x, y: front })), ...shuffled(xs).map((x) => ({ x, y: back }))];
  for (const id of team) {
    const c = cells.find((cc) => !used.has(`${cc.x},${cc.y}`))!;
    used.add(`${c.x},${c.y}`);
    out.push({ item: id, pos: c });
  }
  return out;
}

/* ---------------- バトル：浅い先読み（ミニマックス） ---------------- */

const WIN = 100000;

function torusDist(a: Coord, b: Coord, n: number) {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.min(dx, n - dx) + Math.min(dy, n - dy);
}

function battleMoves(state: GameState): Action[] {
  const b = state.battle!;
  if (mustPass(state)) return [{ type: 'PASS', player: b.current }];
  return legalActions(b, b.current, state.config).map(({ uid, mirror }) => ({ type: 'MOVE', player: b.current, uid, ...(mirror ? { mirror } : {}) }));
}

function tryApply(state: GameState, a: Action): GameState | null {
  try {
    return applyAction(state, a);
  } catch {
    return null;
  }
}

/** me から見た静的評価 */
function evaluate(state: GameState, me: PlayerId): number {
  if (state.phase === 'result') {
    const w = state.result?.winner;
    return w === me ? WIN : w ? -WIN : 0;
  }
  const b = state.battle!;
  const n = state.config.boardSize;
  const opp = otherPlayer(me);
  let s = 0;
  for (const p of b.pieces) {
    const target = p.owner === me ? b.flags[opp] : b.flags[me];
    const d = torusDist(p.pos, target, n);
    const v = 10 - d; // 相手の旗に近いほど良い
    s += p.owner === me ? v : -v;
    if (p.stunTurns > 0) s += p.owner === me ? -3 : 3;
  }
  // 機動力と「次に旗を取れる手」（脅威）の数
  for (const side of [me, opp]) {
    const sign = side === me ? 1 : -1;
    for (const p of b.pieces) {
      if (p.owner !== side) continue;
      const ev = evaluateMove(b, p.uid, state.config);
      if (!ev.legal) continue;
      s += sign * (ev.outcome === 'win' ? 40 : 1.5);
    }
  }
  return s;
}

/** 1手の思考で調べる局面数の上限（遅い端末で固まらないように） */
const NODE_BUDGET = 6000;
let nodes = 0;

function search(state: GameState, me: PlayerId, depth: number, alpha: number, beta: number): number {
  nodes++;
  if (depth === 0 || state.phase !== 'battle' || nodes > NODE_BUDGET) return evaluate(state, me);
  const maximizing = state.battle!.current === me;
  const moves = battleMoves(state);
  let best = maximizing ? -Infinity : Infinity;
  for (const a of moves) {
    const next = tryApply(state, a);
    if (!next) continue;
    // 早く勝つ・遅く負けるを好む
    const v = search(next, me, depth - 1, alpha, beta) * 0.999;
    if (maximizing) {
      best = Math.max(best, v);
      alpha = Math.max(alpha, v);
    } else {
      best = Math.min(best, v);
      beta = Math.min(beta, v);
    }
    if (beta <= alpha) break;
  }
  return best === -Infinity || best === Infinity ? evaluate(state, me) : best;
}

export function chooseBattleAction(state: GameState, level: CpuLevel, rand: () => number = Math.random): Action {
  const me = state.battle!.current;
  const { depth, noise } = CPU_PARAMS[level];
  nodes = 0;
  let best: Action | null = null;
  let bestV = -Infinity;
  for (const a of battleMoves(state)) {
    const next = tryApply(state, a);
    if (!next) continue;
    if (next.phase === 'result' && next.result?.winner === me) return a; // 勝てる手は即指す
    const v = search(next, me, depth - 1, -Infinity, Infinity) + (rand() - 0.5) * noise;
    if (v > bestV) {
      bestV = v;
      best = a;
    }
  }
  return best ?? { type: 'PASS', player: me };
}
