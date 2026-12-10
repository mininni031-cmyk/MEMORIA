import { describe, expect, it } from 'vitest';
import { applyAction } from '../engine/gameState';
import { evaluateMove, flagAuraRadius } from '../engine/collision';
import { GAME_CONFIG } from '../data/gameConfig';
import { battleState } from './helpers';

// R1_01 = 前1。P2 の旗 (4,0) の真下 (4,1) へ (4,2) から進む
const setup = (turnCount: number) => {
  const s = battleState({
    pieces: [
      { owner: 'P1', defId: 'R1_01', pos: { x: 4, y: 2 } },
      { owner: 'P2', defId: 'R1_02', pos: { x: 0, y: 4 } },
    ],
    flags: { P1: { x: 0, y: 8 }, P2: { x: 4, y: 0 } },
  });
  return { ...s, battle: { ...s.battle!, turnCount } };
};

describe('旗の守りが崩れる（長期戦の決着ルール）', () => {
  it('範囲は30手目から1マス、60手目から2マス、90手目から3マス', () => {
    expect(flagAuraRadius(29, GAME_CONFIG)).toBe(0);
    expect(flagAuraRadius(30, GAME_CONFIG)).toBe(1);
    expect(flagAuraRadius(59, GAME_CONFIG)).toBe(1);
    expect(flagAuraRadius(60, GAME_CONFIG)).toBe(2);
    expect(flagAuraRadius(90, GAME_CONFIG)).toBe(3);
  });

  it('29手目まで：旗の隣に着地してもただの移動', () => {
    const s = setup(29);
    expect(evaluateMove(s.battle!, 'P1:R1_01', s.config).outcome).toBe('move');
  });

  it('30手目から：旗の隣に着地すると勝ち', () => {
    const s = setup(30);
    const ev = evaluateMove(s.battle!, 'P1:R1_01', s.config);
    expect(ev.outcome).toBe('win');
    expect(ev.auraWin).toBe(true);
    const n = applyAction(s, { type: 'MOVE', player: 'P1', uid: 'P1:R1_01' });
    expect(n.phase).toBe('result');
    expect(n.result).toEqual({ winner: 'P1', reason: 'flag' });
  });

  it('無効にもできる（flagAuraTurn: null）', () => {
    const s = setup(80);
    const off = { ...s, config: { ...s.config, flagAuraTurn: null } };
    expect(evaluateMove(off.battle!, 'P1:R1_01', off.config).outcome).toBe('move');
  });
});
