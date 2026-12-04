import type { Dir } from '../types/game';

export const DIRS: Dir[] = ['U', 'D', 'L', 'R'];

const OPPOSITE: Record<Dir, Dir> = { U: 'D', D: 'U', L: 'R', R: 'L' };

export function opposite(d: Dir): Dir {
  return OPPOSITE[d];
}

export function isPerpendicular(a: Dir, b: Dir): boolean {
  const vertical = (d: Dir) => d === 'U' || d === 'D';
  return vertical(a) !== vertical(b);
}

export type PatternError = 'empty' | 'badChar' | 'reverse' | 'tooManyTurns' | 'lengthMismatch';

/**
 * 移動パターン（P1視点の文字列）の妥当性チェック。
 * - 上下左右のみ（斜めは文字として表現不可＝badChar）
 * - 直角に曲がれるのは1回まで
 * - 180度の折り返し禁止
 * - expectedLength 指定時は長さ（＝ランク）一致を要求
 */
export function validatePattern(path: string, expectedLength?: number): PatternError | null {
  if (path.length === 0) return 'empty';
  for (const c of path) if (!DIRS.includes(c as Dir)) return 'badChar';
  if (expectedLength !== undefined && path.length !== expectedLength) return 'lengthMismatch';
  let turns = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1] as Dir;
    const b = path[i] as Dir;
    if (a === b) continue;
    if (b === OPPOSITE[a]) return 'reverse';
    turns++;
    if (turns > 1) return 'tooManyTurns';
  }
  return null;
}

export function isValidPattern(path: string, expectedLength?: number): boolean {
  return validatePattern(path, expectedLength) === null;
}

/** 入力途中の経路として、次に dir を追加できるか（UIの入力制御用） */
export function canAppend(prefix: string, dir: Dir, maxLength: number): boolean {
  if (prefix.length >= maxLength) return false;
  return validatePattern(prefix + dir) === null;
}

/** 指定マス数の全パターンを生成（直進＋1回だけ直角に曲がる経路） */
export function generatePatterns(length: number): string[] {
  const out: string[] = [];
  for (const d of DIRS) out.push(d.repeat(length));
  for (let first = 1; first < length; first++) {
    for (const a of DIRS) {
      for (const b of DIRS) {
        if (!isPerpendicular(a, b)) continue;
        out.push(a.repeat(first) + b.repeat(length - first));
      }
    }
  }
  return out;
}

/** ランク1〜maxRank の全パターン（ランク5まで＝100種類） */
export function generateAllPatterns(maxRank = 5): Record<number, string[]> {
  const res: Record<number, string[]> = {};
  for (let r = 1; r <= maxRank; r++) res[r] = generatePatterns(r);
  return res;
}

const JP: Record<Dir, string> = { U: '前', D: '後', L: '左', R: '右' };

/** "UURRR" -> "前2→右3" */
export function describePattern(path: string): string {
  const segs: string[] = [];
  let i = 0;
  while (i < path.length) {
    let j = i;
    while (j < path.length && path[j] === path[i]) j++;
    segs.push(`${JP[path[i] as Dir]}${j - i}`);
    i = j;
  }
  return segs.join('→');
}
