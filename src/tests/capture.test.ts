import { describe, expect, it } from 'vitest';
import type { Coord, GameState, PlayerId } from '../types/game';
import { applyAction, createInitialState, GameError } from '../engine/gameState';
import { getMonster } from '../data/monsters';
import { captureLanding, captureRoute, hiddenAt } from '../engine/capture';

const start = (seed = 42): GameState => applyAction(createInitialState(seed), { type: 'START_GAME' });
const reveal = (s: GameState) => applyAction(s, { type: 'END_REVEAL' });
const cur = (s: GameState): PlayerId => s.capture!.currentPlayer;
const ack = (s: GameState) => applyAction(s, { type: 'ACK_CAPTURE_RESULT' });
const tap = (s: GameState, answer: Coord) => applyAction(s, { type: 'SUBMIT_ANSWER', player: cur(s), answer });

/** まだ隠れている魔獣の着地点を1つ返す */
const anyHit = (s: GameState): { id: string; pos: Coord } => {
  const id = s.capture!.remaining[0];
  return { id, pos: captureLanding(s, id) };
};
/** どの魔獣も着地していない、未タップの草むら */
const emptyCell = (s: GameState): Coord => {
  for (let y = 0; y < 9; y++)
    for (let x = 0; x < 9; x++) {
      const p = { x, y };
      if (hiddenAt(s, p).length === 0 && !s.capture!.misses.some((m) => m.x === x && m.y === y)) return p;
    }
  throw new Error('no empty cell');
};

describe('記憶・捕獲フェーズ（草むらをタップして捕まえる）', () => {
  it('ランク1は4種すべてを中央2×2に公開し、公開後は先攻の回答へ', () => {
    const s = start();
    expect(s.capture!.stage).toBe('reveal');
    expect([...s.capture!.candidates].sort()).toEqual(['R1_01', 'R1_02', 'R1_03', 'R1_04']);
    expect(s.config.captureSlots).toContainEqual({ x: 4, y: 4 }); // 中央マスを含む
    const r = reveal(s);
    expect(r.capture!.stage).toBe('answer');
    expect(cur(r)).toBe(r.capture!.starter);
  });

  it('隠れた魔獣は中央の公開マスから固有経路どおりに移動する（P1視点・ループあり）', () => {
    const s = reveal(start());
    for (const id of s.capture!.candidates) {
      const slot = s.config.captureSlots[s.capture!.candidates.indexOf(id)];
      const route = captureRoute(s, id);
      expect(route).toHaveLength(getMonster(id).rank);
      const v = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] }[getMonster(id).path[0] as 'U' | 'D' | 'L' | 'R'];
      expect(route[0]).toEqual({ x: slot.x + v[0], y: slot.y + v[1] });
    }
    // ランク5：前5 は中央から上端を越えて下側へループする
    let r5 = start();
    for (let i = 0; i < 4; i++) {
      r5 = reveal(r5);
      r5 = ack(tap(r5, anyHit(r5).pos));
      r5 = ack(tap(r5, anyHit(r5).pos));
    }
    expect(r5.capture!.rank).toBe(5);
    const slot = r5.config.captureSlots[r5.capture!.candidates.indexOf('R5_01')];
    expect(captureLanding(r5, 'R5_01')).toEqual({ x: slot.x, y: (slot.y - 5 + 9) % 9 });
  });

  it('魔獣がいる草むらをタップするとその魔獣を捕まえ、相手の番になる', () => {
    let s = reveal(start());
    const p = cur(s);
    const { pos } = anyHit(s);
    const expected = hiddenAt(s, pos);
    s = tap(s, pos);
    const res = s.capture!.lastResult!;
    expect(res.kind).toBe('correct');
    expect(expected).toContain(res.defId);
    expect(s.teams[p]).toEqual([res.defId]);
    expect(s.capture!.remaining).not.toContain(res.defId);
    s = ack(s);
    expect(cur(s)).not.toBe(p);
  });

  it('空っぽの草むらは外れ：相手の番になり、そのマスは空として記録され再選択できない', () => {
    let s = reveal(start());
    const p = cur(s);
    const empty = emptyCell(s);
    s = tap(s, empty);
    expect(s.capture!.lastResult).toMatchObject({ kind: 'wrong', player: p, defId: null, answer: empty });
    expect(s.teams[p]).toEqual([]);
    expect(s.capture!.missCount).toBe(1);
    expect(s.capture!.misses).toContainEqual(empty);
    s = ack(s);
    expect(cur(s)).not.toBe(p);
    expect(() => tap(s, empty)).toThrow(GameError);
  });

  it('時間切れは外れとして扱う', () => {
    let s = reveal(start());
    const p = cur(s);
    s = applyAction(s, { type: 'CAPTURE_TIMEOUT', player: p });
    expect(s.capture!.lastResult!.kind).toBe('timeout');
    expect(s.capture!.missCount).toBe(1);
    expect(s.teams[p]).toEqual([]);
    expect(cur(ack(s))).not.toBe(p);
  });

  it('手番外の回答・捕獲済みプレイヤーの回答は拒否（各ランク1体まで）', () => {
    let s = reveal(start());
    const p = cur(s);
    const other: PlayerId = p === 'P1' ? 'P2' : 'P1';
    expect(() => applyAction(s, { type: 'SUBMIT_ANSWER', player: other, answer: { x: 0, y: 0 } })).toThrow(GameError);
    s = ack(tap(s, anyHit(s).pos));
    // p は捕獲済み：相手が外しても p に手番は戻らない
    s = ack(tap(s, emptyCell(s)));
    expect(cur(s)).toBe(other);
    expect(() => applyAction(s, { type: 'SUBMIT_ANSWER', player: p, answer: { x: 0, y: 0 } })).toThrow(GameError);
  });

  it('ランク内の外れが合計3回で、未捕獲プレイヤーへ残り候補からランダム付与', () => {
    let s = reveal(start());
    for (let i = 0; i < 3; i++) {
      s = tap(s, emptyCell(s));
      if (i < 2) s = ack(s);
    }
    const grants = s.capture!.lastResult!.grants!;
    expect(grants).toHaveLength(2); // 両者未捕獲 → 両者に付与
    expect(new Set(grants.map((g) => g.defId)).size).toBe(2);
    expect(s.teams.P1).toHaveLength(1);
    expect(s.teams.P2).toHaveLength(1);
    s = ack(s);
    expect(s.capture!.rank).toBe(2); // 次のランクへ
  });

  it('片方が捕獲済みで残りが3回外す → 残りのプレイヤーのみに付与', () => {
    let s = reveal(start());
    s = ack(tap(s, anyHit(s).pos)); // 外れ0回のまま1人目が捕獲
    const p = cur(s);
    for (let i = 0; i < 3; i++) {
      s = tap(s, emptyCell(s));
      if (i < 2) s = ack(s);
    }
    expect(s.capture!.lastResult!.grants).toEqual([{ player: p, defId: s.teams[p][0] }]);
  });

  it('同じ草むらに2体が着地していれば、そのどちらか1体を捕まえる', () => {
    let s = reveal(start(1));
    // 候補の着地点を書き換えたのと同等の状況を作る：同じマスに着地している組を探す
    for (let seed = 1; seed < 400; seed++) {
      const t = reveal(start(seed));
      const lands = t.capture!.candidates.map((id) => captureLanding(t, id));
      const dup = lands.findIndex((a, i) => lands.some((b, j) => j !== i && a.x === b.x && a.y === b.y));
      if (dup >= 0) {
        s = t;
        const pos = lands[dup];
        const both = hiddenAt(s, pos);
        expect(both.length).toBeGreaterThanOrEqual(2);
        const after = tap(s, pos);
        expect(both).toContain(after.capture!.lastResult!.defId);
        expect(after.capture!.remaining.filter((id) => both.includes(id))).toHaveLength(both.length - 1);
        return;
      }
    }
    throw new Error('重なりの例が見つからない');
  });

  it('ランクフェーズが1→5の順に進み、開始プレイヤーが交代し、各ランク1体ずつ', () => {
    let s = start(7);
    const starters: PlayerId[] = [];
    for (let rank = 1; rank <= 5; rank++) {
      expect(s.phase).toBe('capture');
      expect(s.capture!.rank).toBe(rank);
      starters.push(s.capture!.starter);
      s = reveal(s);
      s = ack(tap(s, anyHit(s).pos));
      s = ack(tap(s, anyHit(s).pos));
    }
    expect(starters).toEqual(['P1', 'P2', 'P1', 'P2', 'P1']);
    expect(s.phase).toBe('teamComplete');
    for (const p of ['P1', 'P2'] as PlayerId[]) {
      expect(s.teams[p].map((id) => getMonster(id).rank)).toEqual([1, 2, 3, 4, 5]);
    }
    expect(s.teams.P1.filter((id) => s.teams.P2.includes(id))).toEqual([]);
  });
});
