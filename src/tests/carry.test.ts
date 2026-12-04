import { describe, expect, it } from 'vitest';
import { applyAction, GameError } from '../engine/gameState';
import { evaluateMove } from '../engine/collision';
import { positionKey } from '../engine/victory';
import { battleState, pos } from './helpers';

const piece = (s: ReturnType<typeof battleState>, uid: string) => s.battle!.pieces.find((p) => p.uid === uid)!;
const move = (s: ReturnType<typeof battleState>, uid: string) =>
  applyAction(s, { type: 'MOVE', player: s.battle!.current, uid });

describe('背負いルール', () => {
  // P1: ヤドロン(後1) が ライガニ(右1) を背負う配置
  const base = () =>
    battleState({
      pieces: [
        { owner: 'P1', defId: 'R1_02', pos: { x: 4, y: 3 } }, // 後1 → (4,4)
        { owner: 'P1', defId: 'R1_04', pos: { x: 4, y: 4 } }, // 右1
        { owner: 'P1', defId: 'R2_01', pos: { x: 0, y: 6 } }, // 前2（待ち手用）
        { owner: 'P2', defId: 'R1_03', pos: { x: 8, y: 0 } }, // P2の左=画面右 → (0,0)
        { owner: 'P2', defId: 'R4_01', pos: { x: 2, y: 1 } }, // 待ち手用：画面下へ4
      ],
      flags: { P1: { x: 0, y: 8 }, P2: { x: 6, y: 4 } },
    });

  it('味方に着地するとその味方を背負い、同じマスに重なる', () => {
    const s0 = base();
    expect(evaluateMove(s0.battle!, 'P1:R1_02', s0.config)).toMatchObject({ legal: true, outcome: 'carry' });
    const s = move(s0, 'P1:R1_02');
    expect(pos(s, 'P1:R1_02')).toEqual({ x: 4, y: 4 });
    expect(pos(s, 'P1:R1_04')).toEqual({ x: 4, y: 4 });
    expect(piece(s, 'P1:R1_02').carrying).toBe('P1:R1_04');
    expect(piece(s, 'P1:R1_04').ridingOn).toBe('P1:R1_02');
    expect(s.battle!.lastMove).toMatchObject({ outcome: 'carry', carriedUid: 'P1:R1_04' });
  });

  it('背負ったまま移動すると上の魔獣も一緒に動く', () => {
    let s = move(base(), 'P1:R1_02'); // 背負う
    s = move(s, 'P2:R4_01'); // P2の手
    s = move(s, 'P1:R1_02'); // 後1 → (4,5)
    expect(pos(s, 'P1:R1_02')).toEqual({ x: 4, y: 5 });
    expect(pos(s, 'P1:R1_04')).toEqual({ x: 4, y: 5 });
    expect(piece(s, 'P1:R1_04').ridingOn).toBe('P1:R1_02');
  });

  it('背負われた魔獣は自分の経路で降りる（1手使う）。降りた後は別々', () => {
    let s = move(base(), 'P1:R1_02');
    s = move(s, 'P2:R4_01');
    s = move(s, 'P1:R1_04'); // 右1 で降りる → (5,4)
    expect(pos(s, 'P1:R1_04')).toEqual({ x: 5, y: 4 });
    expect(pos(s, 'P1:R1_02')).toEqual({ x: 4, y: 4 });
    expect(piece(s, 'P1:R1_04').ridingOn).toBeNull();
    expect(piece(s, 'P1:R1_02').carrying).toBeNull();
    expect(s.battle!.lastMove?.dismount).toBe(true);
  });

  it('降りた先が敵の旗なら勝利（横移動の魔獣が運ばれて旗を取る）', () => {
    let s = move(base(), 'P1:R1_02');
    s = move(s, 'P2:R4_01');
    s = move(s, 'P1:R1_02'); // (4,5) へ
    s = move(s, 'P2:R4_01');
    // 敵の旗を (5,5) に置き直した局面で、ライガニが降りて右1
    const t = battleState({
      pieces: s.battle!.pieces.map((p) => ({ owner: p.owner, defId: p.defId, pos: p.pos, stunTurns: p.stunTurns })),
      flags: { P1: { x: 0, y: 8 }, P2: { x: 5, y: 5 } },
    });
    // battleState は背負い関係を持たないので付け直す
    t.battle!.pieces = t.battle!.pieces.map((p) =>
      p.uid === 'P1:R1_02' ? { ...p, carrying: 'P1:R1_04' } : p.uid === 'P1:R1_04' ? { ...p, ridingOn: 'P1:R1_02' } : p,
    );
    const end = move(t, 'P1:R1_04');
    expect(end.result).toEqual({ winner: 'P1', reason: 'flag' });
  });

  it('背負えるのは1体まで：2体重なったマスや、背負っている側からは背負えない', () => {
    let s = move(base(), 'P1:R1_02'); // (4,4) に2体
    s = move(s, 'P2:R4_01');
    // 前2 の R2_01 を (4,6) に置いた局面：前2 → (4,4) は2体重なり → 不可
    const t = battleState({
      pieces: [
        { owner: 'P1', defId: 'R1_02', pos: { x: 4, y: 4 } },
        { owner: 'P1', defId: 'R1_04', pos: { x: 4, y: 4 } },
        { owner: 'P1', defId: 'R2_01', pos: { x: 4, y: 6 } },
        { owner: 'P2', defId: 'R4_01', pos: { x: 8, y: 8 } },
      ],
    });
    t.battle!.pieces = t.battle!.pieces.map((p) =>
      p.uid === 'P1:R1_02' ? { ...p, carrying: 'P1:R1_04' } : p.uid === 'P1:R1_04' ? { ...p, ridingOn: 'P1:R1_02' } : p,
    );
    expect(evaluateMove(t.battle!, 'P1:R2_01', t.config).reason).toBe('ownMonster');
    void s;
  });

  it('背負ったまま敵に着地すると2体ごと位置交換、敵に重なり上へ着地されると2体ごと飛ばされ行動不可', () => {
    const t = battleState({
      pieces: [
        { owner: 'P1', defId: 'R1_01', pos: { x: 4, y: 5 } }, // 前1 → (4,4)
        { owner: 'P1', defId: 'R1_03', pos: { x: 4, y: 5 } }, // 背負われている
        { owner: 'P2', defId: 'R1_02', pos: { x: 4, y: 4 } }, // P2の後1=画面上 → (4,3)
        { owner: 'P2', defId: 'R4_01', pos: { x: 8, y: 0 } },
      ],
    });
    t.battle!.pieces = t.battle!.pieces.map((p) =>
      p.uid === 'P1:R1_01' ? { ...p, carrying: 'P1:R1_03' } : p.uid === 'P1:R1_03' ? { ...p, ridingOn: 'P1:R1_01' } : p,
    );
    const s = move(t, 'P1:R1_01');
    expect(pos(s, 'P1:R1_01')).toEqual({ x: 4, y: 4 });
    expect(pos(s, 'P1:R1_03')).toEqual({ x: 4, y: 4 });
    expect(pos(s, 'P2:R1_02')).toEqual({ x: 4, y: 5 });

    // 逆：敵が2体重なりに着地 → 2体とも飛ばされて行動不可
    const u = battleState({
      pieces: [
        { owner: 'P1', defId: 'R1_01', pos: { x: 4, y: 3 } },
        { owner: 'P1', defId: 'R1_03', pos: { x: 4, y: 3 } },
        { owner: 'P2', defId: 'R1_02', pos: { x: 4, y: 4 } }, // P2の後1=画面上 → (4,3)
        { owner: 'P1', defId: 'R4_01', pos: { x: 0, y: 8 } },
      ],
      current: 'P2',
    });
    u.battle!.pieces = u.battle!.pieces.map((p) =>
      p.uid === 'P1:R1_01' ? { ...p, carrying: 'P1:R1_03' } : p.uid === 'P1:R1_03' ? { ...p, ridingOn: 'P1:R1_01' } : p,
    );
    const v = move(u, 'P2:R1_02');
    expect(pos(v, 'P1:R1_01')).toEqual({ x: 4, y: 4 });
    expect(pos(v, 'P1:R1_03')).toEqual({ x: 4, y: 4 });
    expect(piece(v, 'P1:R1_01').stunTurns).toBe(1);
    expect(piece(v, 'P1:R1_03').stunTurns).toBe(1);
    expect(piece(v, 'P1:R1_03').ridingOn).toBe('P1:R1_01'); // 背負ったまま
  });

  it('降りるときは敵と入れ替われない', () => {
    const t = battleState({
      pieces: [
        { owner: 'P1', defId: 'R4_01', pos: { x: 4, y: 5 } },
        { owner: 'P1', defId: 'R1_04', pos: { x: 4, y: 5 } }, // 降りると (5,5)
        { owner: 'P2', defId: 'R1_02', pos: { x: 5, y: 5 } },
      ],
    });
    t.battle!.pieces = t.battle!.pieces.map((p) =>
      p.uid === 'P1:R4_01' ? { ...p, carrying: 'P1:R1_04' } : p.uid === 'P1:R1_04' ? { ...p, ridingOn: 'P1:R4_01' } : p,
    );
    expect(evaluateMove(t.battle!, 'P1:R1_04', t.config).reason).toBe('dismountSwap');
    expect(() => move(t, 'P1:R1_04')).toThrow(GameError);
  });

  it('背負い関係は局面の同一判定に含まれる', () => {
    const a = base();
    const s = move(a, 'P1:R1_02');
    const k1 = positionKey(s.battle!);
    const sep = { ...s.battle!, pieces: s.battle!.pieces.map((p) => ({ ...p, carrying: null, ridingOn: null })) };
    expect(positionKey(sep)).not.toBe(k1);
  });
});
