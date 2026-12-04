import { describe, expect, it } from 'vitest';
import type { GameState, PlayerId } from '../types/game';
import { applyAction, createInitialState, GameError } from '../engine/gameState';
import { getMonster } from '../data/monsters';
import { captureLanding, captureRoute } from '../engine/capture';

const start = (seed = 42): GameState => applyAction(createInitialState(seed), { type: 'START_GAME' });
const reveal = (s: GameState) => applyAction(s, { type: 'END_REVEAL' });
const cur = (s: GameState): PlayerId => s.capture!.currentPlayer;
const correctAnswer = (s: GameState) => captureLanding(s, s.capture!.target!);
const wrongAnswer = (s: GameState) => {
  const c = correctAnswer(s);
  return { x: (c.x + 1) % 9, y: c.y };
};
const ack = (s: GameState) => applyAction(s, { type: 'ACK_CAPTURE_RESULT' });

describe('記憶・捕獲フェーズ', () => {
  it('ランク1は4種すべてを中央2×2に公開し、公開後に伏せて対象を提示する', () => {
    const s = start();
    expect(s.capture!.stage).toBe('reveal');
    expect([...s.capture!.candidates].sort()).toEqual(['R1_01', 'R1_02', 'R1_03', 'R1_04']);
    expect(s.config.captureSlots).toContainEqual({ x: 4, y: 4 }); // 中央マスを含む
    const r = reveal(s);
    expect(r.capture!.stage).toBe('answer');
    expect(r.capture!.candidates).toContain(r.capture!.target);
  });

  it('隠れた魔獣は中央の公開マスから固有経路どおりに移動する（P1視点・ループあり）', () => {
    const s = reveal(start());
    for (const id of s.capture!.candidates) {
      const slot = s.config.captureSlots[s.capture!.candidates.indexOf(id)];
      const route = captureRoute(s, id);
      expect(route).toHaveLength(getMonster(id).rank);
      const dir = getMonster(id).path[0];
      const v = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] }[dir as 'U' | 'D' | 'L' | 'R'];
      expect(route[0]).toEqual({ x: slot.x + v[0], y: slot.y + v[1] });
    }
    // ランク5：前5 は中央から上端を越えて下側へループする
    let r5 = start();
    for (let i = 0; i < 4; i++) {
      r5 = reveal(r5);
      r5 = ack(applyAction(r5, { type: 'SUBMIT_ANSWER', player: cur(r5), answer: correctAnswer(r5) }));
      r5 = ack(applyAction(r5, { type: 'SUBMIT_ANSWER', player: cur(r5), answer: correctAnswer(r5) }));
    }
    expect(r5.capture!.rank).toBe(5);
    const slot = r5.config.captureSlots[r5.capture!.candidates.indexOf('R5_01')];
    expect(captureLanding(r5, 'R5_01')).toEqual({ x: slot.x, y: (slot.y - 5 + 9) % 9 });
  });

  it('捕獲成功：正解したプレイヤーのチームに加入し、相手に別の対象を提示', () => {
    let s = reveal(start());
    const p = cur(s);
    const target = s.capture!.target!;
    s = applyAction(s, { type: 'SUBMIT_ANSWER', player: p, answer: correctAnswer(s) });
    expect(s.capture!.lastResult).toMatchObject({ kind: 'correct', player: p, defId: target });
    expect(s.teams[p]).toEqual([target]);
    s = ack(s);
    expect(cur(s)).not.toBe(p);
    expect(s.capture!.target).not.toBe(target);
    expect(s.capture!.remaining).not.toContain(target);
  });

  it('捕獲失敗：相手に手番が移り、同じ対象のまま', () => {
    let s = reveal(start());
    const p = cur(s);
    const target = s.capture!.target!;
    s = applyAction(s, { type: 'SUBMIT_ANSWER', player: p, answer: wrongAnswer(s) });
    expect(s.capture!.lastResult).toMatchObject({ kind: 'wrong', player: p, defId: target });
    expect(s.teams[p]).toEqual([]);
    s = ack(s);
    expect(cur(s)).not.toBe(p);
    expect(s.capture!.target).toBe(target);
    expect(s.capture!.failuresOnTarget).toBe(1);
  });

  it('時間切れは失敗として扱う', () => {
    let s = reveal(start());
    const p = cur(s);
    s = applyAction(s, { type: 'CAPTURE_TIMEOUT', player: p });
    expect(s.capture!.lastResult!.kind).toBe('timeout');
    expect(s.teams[p]).toEqual([]);
    expect(cur(ack(s))).not.toBe(p);
  });

  it('手番外の回答・捕獲済みプレイヤーの回答は拒否', () => {
    let s = reveal(start());
    const p = cur(s);
    const other: PlayerId = p === 'P1' ? 'P2' : 'P1';
    expect(() => applyAction(s, { type: 'SUBMIT_ANSWER', player: other, answer: { x: 0, y: 0 } })).toThrow(GameError);
    s = ack(applyAction(s, { type: 'SUBMIT_ANSWER', player: p, answer: correctAnswer(s) }));
    // p は捕獲済み：相手が失敗しても p に手番は戻らない（各ランク1体まで）
    s = ack(applyAction(s, { type: 'SUBMIT_ANSWER', player: other, answer: wrongAnswer(s) }));
    expect(cur(s)).toBe(other);
    expect(() => applyAction(s, { type: 'SUBMIT_ANSWER', player: p, answer: { x: 0, y: 0 } })).toThrow(GameError);
  });

  it('同じ対象への失敗が3回で、未捕獲プレイヤーへ残り候補からランダム付与', () => {
    let s = reveal(start());
    const target = s.capture!.target!;
    for (let i = 0; i < 3; i++) {
      s = applyAction(s, { type: 'SUBMIT_ANSWER', player: cur(s), answer: wrongAnswer(s) });
      if (i < 2) s = ack(s);
    }
    const grants = s.capture!.lastResult!.grants!;
    expect(grants).toHaveLength(2); // 両者未捕獲 → 両者に付与
    expect(new Set(grants.map((g) => g.defId)).size).toBe(2);
    expect(s.teams.P1).toHaveLength(1);
    expect(s.teams.P2).toHaveLength(1);
    expect(s.capture!.target).toBeNull();
    void target;
    s = ack(s);
    expect(s.capture!.rank).toBe(2); // 次のランクへ
  });

  it('片方が捕獲済みの状態で残りが3回失敗 → 残りのプレイヤーのみに付与', () => {
    let s = reveal(start());
    s = ack(applyAction(s, { type: 'SUBMIT_ANSWER', player: cur(s), answer: correctAnswer(s) }));
    const p = cur(s);
    for (let i = 0; i < 3; i++) {
      s = applyAction(s, { type: 'SUBMIT_ANSWER', player: p, answer: wrongAnswer(s) });
      if (i < 2) s = ack(s);
    }
    expect(s.capture!.lastResult!.grants).toEqual([{ player: p, defId: s.teams[p][0] }]);
  });

  it('ランクフェーズが1→5の順に進み、開始プレイヤーが交代し、各ランク1体ずつ', () => {
    let s = start(7);
    const starters: PlayerId[] = [];
    for (let rank = 1; rank <= 5; rank++) {
      expect(s.phase).toBe('capture');
      expect(s.capture!.rank).toBe(rank);
      starters.push(s.capture!.starter);
      s = reveal(s);
      s = ack(applyAction(s, { type: 'SUBMIT_ANSWER', player: cur(s), answer: correctAnswer(s) }));
      s = ack(applyAction(s, { type: 'SUBMIT_ANSWER', player: cur(s), answer: correctAnswer(s) }));
    }
    expect(starters).toEqual(['P1', 'P2', 'P1', 'P2', 'P1']);
    expect(s.phase).toBe('teamComplete');
    for (const p of ['P1', 'P2'] as PlayerId[]) {
      expect(s.teams[p].map((id) => getMonster(id).rank)).toEqual([1, 2, 3, 4, 5]);
    }
    // 同じモンスターを両者が持つことはない
    expect(s.teams.P1.filter((id) => s.teams.P2.includes(id))).toEqual([]);
  });
});
