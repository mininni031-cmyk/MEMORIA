import type { Coord, Dir, PlayerId } from '../types/game';

/** P1視点の方向 → 画面上のベクトル（yは下向きが正） */
const P1_VEC: Record<Dir, Coord> = {
  U: { x: 0, y: -1 },
  D: { x: 0, y: 1 },
  L: { x: -1, y: 0 },
  R: { x: 1, y: 0 },
};

const ROTATE_180: Record<Dir, Dir> = { U: 'D', D: 'U', L: 'R', R: 'L' };

/** プレイヤー視点の方向を画面上の絶対方向に変換（P2は180度回転） */
export function toScreenDir(dir: Dir, owner: PlayerId): Dir {
  return owner === 'P1' ? dir : ROTATE_180[dir];
}

/** 経路文字列全体を画面上の絶対方向に変換 */
export function toScreenPath(path: string, owner: PlayerId): string {
  return [...path].map((c) => toScreenDir(c as Dir, owner)).join('');
}

export function dirVector(dir: Dir, owner: PlayerId): Coord {
  return P1_VEC[toScreenDir(dir, owner)];
}

/** ループ盤面での1マス移動。nextX = (x + dx + size) % size */
export function stepWrap(pos: Coord, d: Coord, size: number): Coord {
  return {
    x: (pos.x + d.x + size) % size,
    y: (pos.y + d.y + size) % size,
  };
}

/**
 * 経路を1マスずつ計算する（着地点だけでなく途中マスも返す）。
 * 戻り値の長さ = 経路長。最後の要素が着地点。
 */
export function traceRoute(start: Coord, path: string, owner: PlayerId, size: number): Coord[] {
  const route: Coord[] = [];
  let cur = start;
  for (const c of path) {
    cur = stepWrap(cur, dirVector(c as Dir, owner), size);
    route.push(cur);
  }
  return route;
}

export function sameCoord(a: Coord | null | undefined, b: Coord | null | undefined): boolean {
  return !!a && !!b && a.x === b.x && a.y === b.y;
}

export function coordKey(c: Coord): string {
  return `${c.x},${c.y}`;
}
