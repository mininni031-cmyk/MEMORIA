import { describe, expect, it } from 'vitest';
import { generateAllPatterns, generatePatterns, validatePattern, describePattern, canAppend } from '../engine/patterns';
import { MONSTERS, monstersOfRank } from '../data/monsters';

describe('移動パターン生成', () => {
  it('合計100種類生成される', () => {
    const all = generateAllPatterns(5);
    const total = Object.values(all).reduce((n, arr) => n + arr.length, 0);
    expect(total).toBe(100);
    const flat = Object.values(all).flat();
    expect(new Set(flat).size).toBe(100); // 重複なし（同じ着地点でも経路違いは別）
  });

  it('各ランクのパターン数が正しい（4/12/20/28/36）', () => {
    expect([1, 2, 3, 4, 5].map((r) => generatePatterns(r).length)).toEqual([4, 12, 20, 28, 36]);
  });

  it('ランクと移動マス数が一致し、すべて妥当なパターン', () => {
    for (let r = 1; r <= 5; r++) {
      for (const p of generatePatterns(r)) {
        expect(p.length).toBe(r);
        expect(validatePattern(p, r)).toBeNull();
      }
    }
  });

  it('魔獣100体：経路100通りに1体ずつ、名前・IDは重複なし', () => {
    expect(MONSTERS).toHaveLength(100);
    const all = Object.values(generateAllPatterns(5)).flat().sort();
    expect(MONSTERS.map((m) => m.path).sort()).toEqual(all);
    expect(new Set(MONSTERS.map((m) => m.id)).size).toBe(100);
    expect(new Set(MONSTERS.map((m) => m.name)).size).toBe(100);
    for (const m of MONSTERS) {
      expect(m.path.length).toBe(m.rank);
      expect(validatePattern(m.path, m.rank)).toBeNull();
      expect(m.image).toBe(`assets/monsters/${m.id}.png`);
    }
  });

  it('捕獲に出る魔獣（画像あり）は各ランク4体以上', () => {
    for (let r = 1; r <= 5; r++) expect(monstersOfRank(r as 1 | 2 | 3 | 4 | 5).length).toBeGreaterThanOrEqual(4);
  });

  it('斜め移動・折り返し・2回以上の曲がり・長さ不一致を拒否する', () => {
    expect(validatePattern('UX')).toBe('badChar'); // 斜め等の不正文字
    expect(validatePattern('UD')).toBe('reverse');
    expect(validatePattern('RRL')).toBe('reverse');
    expect(validatePattern('URU')).toBe('tooManyTurns');
    expect(validatePattern('UUR', 4)).toBe('lengthMismatch'); // 短縮禁止
    expect(validatePattern('')).toBe('empty');
  });

  it('入力途中の制御（折り返し・2回目の曲がり不可）', () => {
    expect(canAppend('U', 'D', 3)).toBe(false);
    expect(canAppend('UR', 'U', 3)).toBe(false);
    expect(canAppend('UR', 'R', 3)).toBe(true);
    expect(canAppend('URR', 'R', 3)).toBe(false); // 長さ超過
  });

  it('表記変換', () => {
    expect(describePattern('UURRR')).toBe('前2→右3');
  });
});
