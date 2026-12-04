import { describe, expect, it } from 'vitest';
import { applyAction, GameError } from '../engine/gameState';
import { evaluateMove } from '../engine/collision';
import { battleState } from './helpers';

const flagSetup = (turnsTaken: { P1: number; P2: number }, current: 'P1' | 'P2' = 'P1') =>
  battleState({
    pieces: [
      { owner: 'P1', defId: 'R1_01', pos: { x: 4, y: 2 } }, // U → (4,1)=P2の旗
      { owner: 'P2', defId: 'R1_01', pos: { x: 4, y: 6 } }, // P2のU=画面下 → (4,7)=P1の旗
      { owner: 'P2', defId: 'R1_03', pos: { x: 0, y: 0 } },
    ],
    flags: { P1: { x: 4, y: 7 }, P2: { x: 4, y: 1 } },
    turnsTaken,
    current,
    turnCount: turnsTaken.P1 + turnsTaken.P2,
  });

describe('勝利判定', () => {
  it('敵の旗のマスに着地すると勝利', () => {
    const s = applyAction(flagSetup({ P1: 1, P2: 1 }), { type: 'MOVE', player: 'P1', uid: 'P1:R1_01' });
    expect(s.phase).toBe('result');
    expect(s.result).toEqual({ winner: 'P1', reason: 'flag' });
  });

  it('P2も旗奪取で勝利する', () => {
    const s = applyAction(flagSetup({ P1: 1, P2: 1 }, 'P2'), { type: 'MOVE', player: 'P2', uid: 'P2:R1_01' });
    expect(s.result).toEqual({ winner: 'P2', reason: 'flag' });
  });
});

describe('初手の旗取り制限', () => {
  it('両者が最初の手番を終えるまで敵の旗には着地できない', () => {
    const s = flagSetup({ P1: 0, P2: 0 });
    expect(evaluateMove(s.battle!, 'P1:R1_01', s.config).reason).toBe('flagProtected');
    expect(() => applyAction(s, { type: 'MOVE', player: 'P1', uid: 'P1:R1_01' })).toThrow(GameError);
    // 後手の初手時点（P1は1手済み・P2は0手）も禁止
    const s2 = flagSetup({ P1: 1, P2: 0 }, 'P2');
    expect(evaluateMove(s2.battle!, 'P2:R1_01', s2.config).reason).toBe('flagProtected');
  });

  it('設定で解除できる', () => {
    const s = battleState({ ...{}, pieces: flagSetup({ P1: 0, P2: 0 }).battle!.pieces, flags: { P1: { x: 4, y: 7 }, P2: { x: 4, y: 1 } }, turnsTaken: { P1: 0, P2: 0 }, config: { firstTurnFlagProtection: false } });
    expect(evaluateMove(s.battle!, 'P1:R1_01', s.config).legal).toBe(true);
  });
});

describe('引き分け判定', () => {
  it('最大手数に到達で引き分け', () => {
    const s = battleState({
      pieces: [
        { owner: 'P1', defId: 'R1_04', pos: { x: 0, y: 5 } },
        { owner: 'P2', defId: 'R1_04', pos: { x: 0, y: 3 } },
      ],
      turnCount: 99,
    });
    const after = applyAction(s, { type: 'MOVE', player: 'P1', uid: 'P1:R1_04' });
    expect(after.phase).toBe('result');
    expect(after.result).toEqual({ winner: null, reason: 'maxTurns' });
  });

  it('同じゲーム状態と手番が3回発生で引き分け', () => {
    // 盤全周を回る直進駒：右へ9回で元に戻るが、往復可能な最小例として
    // P1 R1_04(右) / P2 R1_04(P2視点の右=画面左) を9手ずつ動かすと初期局面に戻る
    let s = battleState({
      pieces: [
        { owner: 'P1', defId: 'R1_04', pos: { x: 0, y: 5 } },
        { owner: 'P2', defId: 'R1_04', pos: { x: 0, y: 3 } },
      ],
      turnCount: 0,
    });
    let moves = 0;
    while (s.phase === 'battle' && moves < 60) {
      const cur = s.battle!.current;
      s = applyAction(s, { type: 'MOVE', player: cur, uid: `${cur}:R1_04` });
      moves++;
    }
    expect(s.result).toEqual({ winner: null, reason: 'repetition' });
    expect(moves).toBe(36); // 18手で1周、初期局面の2回目と3回目
  });

  it('両プレイヤーとも合法手が存在しない場合は引き分け', () => {
    const fullyStuck = battleState({
      pieces: [
        { owner: 'P1', defId: 'R1_01', pos: { x: 2, y: 5 } }, // 上 → (2,4)=自分の旗
        { owner: 'P2', defId: 'R1_01', pos: { x: 6, y: 3 } }, // P2の前=画面下 → (6,4)=自分の旗
        { owner: 'P2', defId: 'R1_03', pos: { x: 3, y: 0 } }, // P2の左=画面右 → (4,0)
        { owner: 'P2', defId: 'R1_04', pos: { x: 5, y: 0 } }, // P2の右=画面左 → (4,0)
      ],
      flags: { P1: { x: 2, y: 4 }, P2: { x: 6, y: 4 } },
      current: 'P2',
      config: { allowCarry: false },
    });
    // P2 が R1_03 を (4,0) へ → P2 の全駒は着地点が味方／自分の旗、P1 も自分の旗で手詰まり
    const end = applyAction(fullyStuck, { type: 'MOVE', player: 'P2', uid: 'P2:R1_03' });
    expect(end.phase).toBe('result');
    expect(end.result).toEqual({ winner: null, reason: 'noMoves' });
  });

  it('行動制限による一時的な手詰まりは引き分けにしない（パスで進行）', () => {
    const s = battleState({
      pieces: [
        { owner: 'P1', defId: 'R1_01', pos: { x: 2, y: 5 }, stunTurns: 1 },
        { owner: 'P2', defId: 'R1_01', pos: { x: 6, y: 3 } },
      ],
      flags: { P1: { x: 0, y: 8 }, P2: { x: 6, y: 4 } },
    });
    const after = applyAction(s, { type: 'PASS', player: 'P1' });
    expect(after.phase).toBe('battle');
    expect(after.battle!.pieces.find((p) => p.uid === 'P1:R1_01')!.stunTurns).toBe(0);
  });
});
