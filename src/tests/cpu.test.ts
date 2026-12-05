import { describe, expect, it } from 'vitest';
import type { Action, GameState, PlayerId } from '../types/game';
import { applyAction, createInitialState } from '../engine/gameState';
import { legalMoves } from '../engine/collision';
import { chooseBattleAction, chooseCaptureCell, choosePlacement } from '../ai/cpu';
import { battleState } from './helpers';
import { isValidCode, makeRoomCode, normalizeCode } from '../net/protocol';

describe('CPU', () => {
  it('勝てる手があれば必ず指す（R1_01=前1 で旗の真下から）', () => {
    const s = battleState({
      pieces: [
        { owner: 'P1', defId: 'R1_01', pos: { x: 4, y: 1 } },
        { owner: 'P1', defId: 'R2_01', pos: { x: 1, y: 6 } },
        { owner: 'P2', defId: 'R1_02', pos: { x: 7, y: 7 } },
      ],
      flags: { P1: { x: 0, y: 8 }, P2: { x: 4, y: 0 } },
    });
    for (const level of ['normal', 'hard'] as const) {
      const a = chooseBattleAction(s, level);
      expect(a).toEqual({ type: 'MOVE', player: 'P1', uid: 'P1:R1_01' });
    }
  });

  it('捕獲・布陣・バトルの判断がすべてルール上有効で、最後まで対局できる', () => {
    let s: GameState = createInitialState(42);
    const act = (a: Action) => (s = applyAction(s, a));
    act({ type: 'START_GAME' });
    while (s.phase === 'capture') {
      const c = s.capture!;
      if (c.stage === 'reveal') act({ type: 'END_REVEAL' });
      else if (c.stage === 'answer') act({ type: 'SUBMIT_ANSWER', player: c.currentPlayer, answer: chooseCaptureCell(s, 'hard') });
      else act({ type: 'ACK_CAPTURE_RESULT' });
    }
    act({ type: 'BEGIN_PLACEMENT' });
    for (const p of ['P1', 'P2'] as PlayerId[]) {
      act({ type: 'START_PLACING', player: p });
      for (const { item, pos } of choosePlacement(s, p)) act({ type: 'PLACE_ITEM', player: p, item, pos });
      act({ type: 'CONFIRM_PLACEMENT', player: p });
    }
    act({ type: 'START_BATTLE' });
    let guard = 0;
    while (s.phase === 'battle' && guard++ < 200) {
      const b = s.battle!;
      const a = chooseBattleAction(s, b.current === 'P1' ? 'hard' : 'normal');
      if (a.type === 'MOVE') expect(legalMoves(b, b.current, s.config)).toContain(a.uid);
      act(a);
    }
    expect(s.phase).toBe('result');
  });
});

describe('オンラインの合言葉', () => {
  it('作った合言葉は有効で、入力のゆれを吸収する', () => {
    const c = makeRoomCode();
    expect(isValidCode(c)).toBe(true);
    expect(normalizeCode(` ${c.toLowerCase()}-x`)).toBe(c);
    expect(isValidCode('ABC')).toBe(false);
  });
});
