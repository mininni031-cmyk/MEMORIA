import { describe, expect, it } from 'vitest';
import type { GameState, PlayerId } from '../types/game';
import { applyAction, createInitialState, GameError } from '../engine/gameState';
import { getMonster } from '../data/monsters';
import { captureLanding, captureRoute } from '../engine/capture';

const start = (seed = 42): GameState => applyAction(createInitialState(seed), { type: 'START_GAME' });
const reveal = (s: GameState) => applyAction(s, { type: 'END_REVEAL' });
const cur = (s: GameState): PlayerId => s.capture!.currentPlayer;
const other = (p: PlayerId): PlayerId => (p === 'P1' ? 'P2' : 'P1');
const ack = (s: GameState) => applyAction(s, { type: 'ACK_CAPTURE_RESULT' });
const pickAny = (s: GameState) => s.capture!.remaining[0];
const hit = (s: GameState, defId = pickAny(s)) =>
  applyAction(s, { type: 'SUBMIT_ANSWER', player: cur(s), defId, answer: captureLanding(s, defId) });
const miss = (s: GameState, defId = pickAny(s)) => {
  const c = captureLanding(s, defId);
  return applyAction(s, { type: 'SUBMIT_ANSWER', player: cur(s), defId, answer: { x: (c.x + 1) % 9, y: (c.y + 4) % 9 } });
};

describe('記憶・捕獲フェーズ（欲しい魔獣を選び、草むらの着地点を当てる）', () => {
  it('ランク1は4種すべてを中央2×2に公開し、公開後は先攻の回答になる', () => {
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
    for (let i = 0; i < 4; i++) r5 = ack(hit(ack(hit(reveal(r5)))));
    expect(r5.capture!.rank).toBe(5);
    const slot = r5.config.captureSlots[r5.capture!.candidates.indexOf('R5_01')];
    expect(captureLanding(r5, 'R5_01')).toEqual({ x: slot.x, y: (slot.y - 5 + 9) % 9 });
  });

  it('捕獲成功：選んだ魔獣の着地点を当てるとチームに加入し、相手の手番へ', () => {
    let s = reveal(start());
    const p = cur(s);
    const want = s.capture!.remaining[2];
    s = hit(s, want);
    expect(s.capture!.lastResult).toMatchObject({ kind: 'correct', player: p, defId: want });
    expect(s.teams[p]).toEqual([want]);
    s = ack(s);
    expect(cur(s)).toBe(other(p));
    expect(s.capture!.remaining).not.toContain(want);
  });

  it('同じマスに着地した別の魔獣を指しても、選んだ魔獣でなければ不正解', () => {
    let s = reveal(start());
    const [a, b] = s.capture!.remaining;
    s = applyAction(s, { type: 'SUBMIT_ANSWER', player: cur(s), defId: a, answer: captureLanding(s, b) });
    const same = JSON.stringify(captureLanding(s, a)) === JSON.stringify(captureLanding(s, b));
    expect(s.capture!.lastResult!.kind).toBe(same ? 'correct' : 'wrong');
  });

  it('捕獲失敗：相手に手番が移り、正しい着地点が結果に含まれる', () => {
    let s = reveal(start());
    const p = cur(s);
    const want = pickAny(s);
    s = miss(s, want);
    expect(s.capture!.lastResult).toMatchObject({ kind: 'wrong', player: p, defId: want, landing: captureLanding(s, want) });
    expect(s.teams[p]).toEqual([]);
    expect(s.capture!.failures[want]).toBe(1);
    s = ack(s);
    expect(cur(s)).toBe(other(p));
  });

  it('時間切れは失敗（選んでいた魔獣があればその失敗に数える）', () => {
    let s = reveal(start());
    const p = cur(s);
    const want = pickAny(s);
    s = applyAction(s, { type: 'CAPTURE_TIMEOUT', player: p, defId: want });
    expect(s.capture!.lastResult).toMatchObject({ kind: 'timeout', defId: want });
    expect(s.capture!.failures[want]).toBe(1);
    expect(cur(ack(s))).toBe(other(p));
    // 未選択のまま時間切れ
    let t = reveal(start());
    t = applyAction(t, { type: 'CAPTURE_TIMEOUT', player: cur(t) });
    expect(t.capture!.lastResult).toMatchObject({ kind: 'timeout', defId: null, landing: null });
  });

  it('手番外・捕獲済みプレイヤー・捕獲済みの魔獣への回答は拒否', () => {
    let s = reveal(start());
    const p = cur(s);
    const taken = pickAny(s);
    expect(() =>
      applyAction(s, { type: 'SUBMIT_ANSWER', player: other(p), defId: taken, answer: { x: 0, y: 0 } }),
    ).toThrow(GameError);
    s = ack(hit(s, taken));
    // 相手は捕まった魔獣を狙えない
    expect(() => applyAction(s, { type: 'SUBMIT_ANSWER', player: cur(s), defId: taken, answer: { x: 0, y: 0 } })).toThrow(GameError);
    // 相手が外しても、捕獲済みの p に手番は戻らない（各ランク1体まで）
    s = ack(miss(s));
    expect(cur(s)).toBe(other(p));
    expect(() => applyAction(s, { type: 'SUBMIT_ANSWER', player: p, defId: pickAny(s), answer: { x: 0, y: 0 } })).toThrow(GameError);
  });

  it('同じ魔獣への失敗が3回で、未捕獲プレイヤーへ残り候補からランダム付与', () => {
    let s = reveal(start());
    const want = pickAny(s);
    for (let i = 0; i < 3; i++) {
      s = miss(s, want);
      if (i < 2) s = ack(s);
    }
    const grants = s.capture!.lastResult!.grants!;
    expect(grants).toHaveLength(2); // 両者未捕獲 → 両者に付与
    expect(new Set(grants.map((g) => g.defId)).size).toBe(2);
    expect(s.teams.P1).toHaveLength(1);
    expect(s.teams.P2).toHaveLength(1);
    expect(ack(s).capture!.rank).toBe(2); // 次のランクへ
  });

  it('別々の魔獣への失敗は合算しない', () => {
    let s = reveal(start());
    const [a, b] = s.capture!.remaining;
    s = ack(miss(s, a));
    s = ack(miss(s, b));
    s = ack(miss(s, a));
    expect(s.capture!.failures).toEqual({ [a]: 2, [b]: 1 });
    expect(s.teams.P1.length + s.teams.P2.length).toBe(0);
  });

  it('ランクフェーズが1→5の順に進み、開始プレイヤーが交代し、各ランク1体ずつ', () => {
    let s = start(7);
    const starters: PlayerId[] = [];
    for (let rank = 1; rank <= 5; rank++) {
      expect(s.phase).toBe('capture');
      expect(s.capture!.rank).toBe(rank);
      starters.push(s.capture!.starter);
      s = ack(hit(ack(hit(reveal(s)))));
    }
    expect(starters).toEqual(['P1', 'P2', 'P1', 'P2', 'P1']);
    expect(s.phase).toBe('teamComplete');
    for (const p of ['P1', 'P2'] as PlayerId[]) {
      expect(s.teams[p].map((id) => getMonster(id).rank)).toEqual([1, 2, 3, 4, 5]);
    }
    expect(s.teams.P1.filter((id) => s.teams.P2.includes(id))).toEqual([]);
  });
});
