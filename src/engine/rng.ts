// 決定的な乱数（mulberry32）。状態は GameState.rngState に保持し、
// 同じシード＋同じアクション列なら必ず同じ結果になる（オンライン同期・リプレイ用）。

export function nextRandom(rngState: number): [number, number] {
  let t = (rngState + 0x6d2b79f5) >>> 0;
  let r = Math.imul(t ^ (t >>> 15), t | 1);
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
  const value = ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  return [value, t];
}

export function randomInt(rngState: number, maxExclusive: number): [number, number] {
  const [v, s] = nextRandom(rngState);
  return [Math.floor(v * maxExclusive), s];
}

export function shuffle<T>(items: readonly T[], rngState: number): [T[], number] {
  const arr = items.slice();
  let s = rngState;
  for (let i = arr.length - 1; i > 0; i--) {
    let j: number;
    [j, s] = randomInt(s, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return [arr, s];
}
