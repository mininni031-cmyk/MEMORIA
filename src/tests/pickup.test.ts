import { describe, expect, it } from 'vitest';
import { applyAction } from '../engine/gameState';
import { evaluateMove } from '../engine/collision';
import { battleState } from './helpers';

// R3_01 = 前3: (4,6)->(4,5)->(4,4)->(4,3)
describe('通り道の味方を拾って背負う', () => {
  it('経路の途中の味方1体を拾い、着地点で背負っている', () => {
    const s = battleState({
      pieces: [
        { owner: 'P1', defId: 'R3_01', pos: { x: 4, y: 6 } },
        { owner: 'P1', defId: 'R1_01', pos: { x: 4, y: 4 } },
      ],
    });
    const ev = evaluateMove(s.battle!, 'P1:R3_01', s.config);
    expect(ev.legal).toBe(true);
    expect(ev.pickup?.uid).toBe('P1:R1_01');
    const n = applyAction(s, { type: 'MOVE', player: 'P1', uid: 'P1:R3_01' });
    const mover = n.battle!.pieces.find((p) => p.uid === 'P1:R3_01')!;
    const rider = n.battle!.pieces.find((p) => p.uid === 'P1:R1_01')!;
    expect(mover.pos).toEqual({ x: 4, y: 3 });
    expect(rider.pos).toEqual({ x: 4, y: 3 });
    expect(mover.carrying).toBe('P1:R1_01');
    expect(rider.ridingOn).toBe('P1:R3_01');
    expect(n.battle!.lastMove?.carriedUid).toBe('P1:R1_01');
  });

  it('拾えるのは1体まで：2体目の味方は通れない／着地点の味方も背負えない', () => {
    const two = battleState({
      pieces: [
        { owner: 'P1', defId: 'R3_01', pos: { x: 4, y: 6 } },
        { owner: 'P1', defId: 'R1_01', pos: { x: 4, y: 5 } },
        { owner: 'P1', defId: 'R1_02', pos: { x: 4, y: 4 } },
      ],
    });
    expect(evaluateMove(two.battle!, 'P1:R3_01', two.config).reason).toBe('pathBlocked');
    const landing = battleState({
      pieces: [
        { owner: 'P1', defId: 'R3_01', pos: { x: 4, y: 6 } },
        { owner: 'P1', defId: 'R1_01', pos: { x: 4, y: 5 } },
        { owner: 'P1', defId: 'R1_02', pos: { x: 4, y: 3 } },
      ],
    });
    expect(evaluateMove(landing.battle!, 'P1:R3_01', landing.config).reason).toBe('ownMonster');
  });

  it('すでに背負っている魔獣は拾えない／敵は拾えない', () => {
    const enemy = battleState({
      pieces: [
        { owner: 'P1', defId: 'R3_01', pos: { x: 4, y: 6 } },
        { owner: 'P2', defId: 'R1_01', pos: { x: 4, y: 4 } },
      ],
    });
    expect(evaluateMove(enemy.battle!, 'P1:R3_01', enemy.config).reason).toBe('pathBlocked');
  });

  it('拾ったあと敵に着地すると、2体で入れ替わる（敵は移動元へ）', () => {
    const s = battleState({
      pieces: [
        { owner: 'P1', defId: 'R3_01', pos: { x: 4, y: 6 } },
        { owner: 'P1', defId: 'R1_01', pos: { x: 4, y: 5 } },
        { owner: 'P2', defId: 'R1_02', pos: { x: 4, y: 3 } },
      ],
    });
    const n = applyAction(s, { type: 'MOVE', player: 'P1', uid: 'P1:R3_01' });
    const get = (u: string) => n.battle!.pieces.find((p) => p.uid === u)!;
    expect(get('P1:R3_01').pos).toEqual({ x: 4, y: 3 });
    expect(get('P1:R1_01').pos).toEqual({ x: 4, y: 3 });
    expect(get('P2:R1_02').pos).toEqual({ x: 4, y: 6 });
  });
});
