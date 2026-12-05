import { describe, expect, it } from 'vitest';
import { applyAction, GameError } from '../engine/gameState';
import { evaluateMove } from '../engine/collision';
import { mustPass } from '../engine/battle';
import { battleState, pos } from './helpers';

describe('衝突判定', () => {
  it('経路途中に味方・敵・旗があると移動不可（飛び越え禁止）', () => {
    // R3_01 UUU: (4,6)->(4,5)->(4,4)->(4,3)
    for (const blocker of [
      { owner: 'P1' as const, defId: 'R1_01' },
      { owner: 'P2' as const, defId: 'R1_01' },
    ]) {
      const s = battleState({
        pieces: [
          { owner: 'P1', defId: 'R3_01', pos: { x: 4, y: 6 } },
          { ...blocker, pos: { x: 4, y: 4 } },
        ],
      });
      const ev = evaluateMove(s.battle!, 'P1:R3_01', s.config);
      expect(ev.legal).toBe(false);
      expect(ev.reason).toBe('pathBlocked');
      expect(() => applyAction(s, { type: 'MOVE', player: 'P1', uid: 'P1:R3_01' })).toThrow(GameError);
    }
    const withFlag = battleState({
      pieces: [{ owner: 'P1', defId: 'R3_01', pos: { x: 4, y: 6 } }],
      flags: { P1: { x: 4, y: 5 }, P2: { x: 0, y: 0 } },
    });
    expect(evaluateMove(withFlag.battle!, 'P1:R3_01', withFlag.config).reason).toBe('pathBlocked');
  });

  it('着地点：空き=移動、味方=不可（背負いルールなし）、自分の旗=不可', () => {
    const s = battleState({
      pieces: [
        { owner: 'P1', defId: 'R1_01', pos: { x: 2, y: 5 } },
        { owner: 'P1', defId: 'R1_04', pos: { x: 5, y: 5 } },
        { owner: 'P1', defId: 'R1_03', pos: { x: 7, y: 5 } }, // 左 → (6,5)=自分の旗
        { owner: 'P1', defId: 'R1_02', pos: { x: 5, y: 4 } }, // 下 → (5,5)=味方
      ],
      flags: { P1: { x: 6, y: 5 }, P2: { x: 0, y: 0 } },
      config: { allowCarry: false },
    });
    expect(evaluateMove(s.battle!, 'P1:R1_01', s.config)).toMatchObject({ legal: true, outcome: 'move' });
    expect(evaluateMove(s.battle!, 'P1:R1_02', s.config).reason).toBe('ownMonster');
    expect(evaluateMove(s.battle!, 'P1:R1_03', s.config).reason).toBe('ownFlag');
    const after = applyAction(s, { type: 'MOVE', player: 'P1', uid: 'P1:R1_01' });
    expect(pos(after, 'P1:R1_01')).toEqual({ x: 2, y: 4 });
    expect(after.battle!.current).toBe('P2');
  });

  it('ループ経路の途中にある駒も衝突する', () => {
    const s = battleState({
      pieces: [
        { owner: 'P1', defId: 'R2_01', pos: { x: 4, y: 0 } }, // UU: (4,8) -> (4,7)
        { owner: 'P2', defId: 'R1_01', pos: { x: 4, y: 8 } },
      ],
    });
    expect(evaluateMove(s.battle!, 'P1:R2_01', s.config)).toMatchObject({
      legal: false,
      reason: 'pathBlocked',
      blockedAt: { x: 4, y: 8 },
    });
  });
});

describe('位置交換', () => {
  const setup = () =>
    battleState({
      pieces: [
        { owner: 'P1', defId: 'R1_01', pos: { x: 4, y: 6 } }, // U → (4,5)
        { owner: 'P2', defId: 'R1_01', pos: { x: 4, y: 5 } }, // P2のU=画面下
        { owner: 'P2', defId: 'R1_03', pos: { x: 0, y: 2 } }, // P2のL=画面右 → (1,2)
        { owner: 'P1', defId: 'R1_04', pos: { x: 8, y: 7 } },
      ],
    });

  it('敵モンスターの位置に着地すると位置を交換する（所有者・経路は不変）', () => {
    const s = applyAction(setup(), { type: 'MOVE', player: 'P1', uid: 'P1:R1_01' });
    expect(pos(s, 'P1:R1_01')).toEqual({ x: 4, y: 5 });
    expect(pos(s, 'P2:R1_01')).toEqual({ x: 4, y: 6 });
    const enemy = s.battle!.pieces.find((p) => p.uid === 'P2:R1_01')!;
    expect(enemy.owner).toBe('P2');
    expect(enemy.defId).toBe('R1_01');
    expect(s.battle!.lastMove?.outcome).toBe('swap');
  });

  it('交換された敵は次の自軍ターンのみ行動不可、その後解除', () => {
    let s = applyAction(setup(), { type: 'MOVE', player: 'P1', uid: 'P1:R1_01' });
    expect(evaluateMove(s.battle!, 'P2:R1_01', s.config).reason).toBe('stunned');
    expect(() => applyAction(s, { type: 'MOVE', player: 'P2', uid: 'P2:R1_01' })).toThrow(GameError);
    // P2は別の駒を動かす
    s = applyAction(s, { type: 'MOVE', player: 'P2', uid: 'P2:R1_03' });
    expect(s.battle!.pieces.find((p) => p.uid === 'P2:R1_01')!.stunTurns).toBe(0);
    s = applyAction(s, { type: 'MOVE', player: 'P1', uid: 'P1:R1_04' });
    // 次のP2ターンでは動ける（P2のU=画面下：(4,6)->(4,7)）
    expect(evaluateMove(s.battle!, 'P2:R1_01', s.config).legal).toBe(true);
  });

  it('行動制限は設定で無効化できる', () => {
    const s0 = battleState({ ...{}, pieces: setup().battle!.pieces.map((p) => ({ ...p })), config: { swapStunTurns: 0 } });
    const s = applyAction(s0, { type: 'MOVE', player: 'P1', uid: 'P1:R1_01' });
    expect(evaluateMove(s.battle!, 'P2:R1_01', s.config).legal).toBe(true);
  });
});

describe('パス処理', () => {
  it('合法手が無いときのみパスでき、手番が移る', () => {
    // P1唯一の駒 R1_01(U) の前に味方旗 → 動けない
    const s = battleState({
      pieces: [
        { owner: 'P1', defId: 'R1_01', pos: { x: 4, y: 5 } },
        { owner: 'P2', defId: 'R1_01', pos: { x: 0, y: 0 } },
      ],
      flags: { P1: { x: 4, y: 4 }, P2: { x: 8, y: 8 } },
    });
    expect(mustPass(s)).toBe(true);
    const after = applyAction(s, { type: 'PASS', player: 'P1' });
    expect(after.battle!.current).toBe('P2');
    expect(after.battle!.lastMove?.pass).toBe(true);
    expect(after.phase).toBe('battle');
    // P2は合法手があるのでパス不可
    expect(() => applyAction(after, { type: 'PASS', player: 'P2' })).toThrow(GameError);
  });
});

describe('道マスのランクバトル', () => {
  it.each([
    ['R1_01', 'R5_01', 5, 'attacker'],
    ['R5_01', 'R1_01', 0, 'defender'],
    ['R1_04', 'R1_01', 4, 'draw'],
  ] as const)('%s が %s に攻める（出発行 %i、結果 %s）', (attacker, defender, startY, result) => {
    const start = { x: attacker === 'R1_04' ? 3 : 4, y: startY };
    const road = { x: 4, y: 4 };
    const uid = `P1:${attacker}`;
    const enemy = `P2:${defender}`;
    const state = battleState({ pieces: [
      { owner: 'P1', defId: attacker, pos: start },
      { owner: 'P2', defId: defender, pos: road },
    ] });
    expect(evaluateMove(state.battle!, uid, state.config)).toMatchObject({ roadBattle: result, outcome: 'roadBattle' });
    const next = applyAction(state, { type: 'MOVE', player: 'P1', uid });
    expect(next.battle!.lastMove?.roadBattle).toBe(result);
    expect(next.battle!.current).toBe('P2');
    const defeated = result === 'attacker' ? enemy : result === 'defender' ? uid : undefined;
    expect(next.battle!.lastMove?.defeatedUid).toBe(defeated);
    expect(next.battle!.pieces.map(p => p.uid)).toEqual([uid, enemy].filter(id => id !== defeated));
    if (defeated !== uid) expect(pos(next, uid)).toEqual(result === 'attacker' ? road : start);
    if (defeated !== enemy) expect(pos(next, enemy)).toEqual(road);
  });
});

it('道への移動時に指定した道端の味方を拾える', () => {
  const state = battleState({ pieces: [
    { owner: 'P1', defId: 'R1_01', pos: { x: 4, y: 5 } },
    { owner: 'P1', defId: 'R2_02', pos: { x: 4, y: 3 } },
    { owner: 'P2', defId: 'R3_01', pos: { x: 0, y: 0 } },
  ] });
  const move = { type: 'MOVE', player: 'P1', uid: 'P1:R1_01' } as const;
  const ordinary = applyAction(state, move);
  expect(pos(ordinary, 'P1:R2_02')).toEqual({ x: 4, y: 3 });
  const next = applyAction(state, { ...move, pickupUid: 'P1:R2_02' });
  expect(pos(next, 'P1:R2_02')).toEqual({ x: 4, y: 4 });
  expect(next.battle!.pieces.find(p => p.uid === 'P1:R2_02')?.ridingOn).toBe(move.uid);
  expect(next.battle!.pieces.find(p => p.uid === move.uid)?.carrying).toBe('P1:R2_02');
  expect(() => applyAction(state, { ...move, pickupUid: 'P2:R3_01' })).toThrow(GameError);
});

it('公開前から続く対局は道マスでも従来の位置交換を再現する', () => {
  const state = battleState({ config: { roadDefeat: false }, pieces: [
    { owner: 'P1', defId: 'R1_01', pos: { x: 4, y: 5 } },
    { owner: 'P2', defId: 'R5_01', pos: { x: 4, y: 4 } },
  ] });
  const next = applyAction(state, { type: 'MOVE', player: 'P1', uid: 'P1:R1_01' });
  expect(pos(next, 'P2:R5_01')).toEqual({ x: 4, y: 5 });
  expect(next.battle!.lastMove?.defeatedUid).toBeUndefined();
});
