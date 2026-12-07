// CPUの強さ確認: npx vite-node scripts/cpu-bench.ts [試合数] [P1:normal|hard|random] [P2:...]
import { GAME_CONFIG } from '../src/data/gameConfig';
import type { Action, GameState, PlayerId } from '../src/types/game';
import { applyAction, createInitialState } from '../src/engine/gameState';
import { legalMoves } from '../src/engine/collision';
import { chooseBattleAction, chooseCaptureCell, choosePlacement, type CpuLevel } from '../src/ai/cpu';

const N = Number(process.argv[2] ?? 50);
const kinds = { P1: process.argv[3] ?? 'hard', P2: process.argv[4] ?? 'random' } as Record<PlayerId, string>;
const res = { P1: 0, P2: 0, draw: 0 } as Record<string, number>;
const reasons: Record<string, number> = {};
let ms = 0, moves = 0;
for (let g = 0; g < N; g++) {
  let s: GameState = createInitialState(g * 7 + 3, { ...GAME_CONFIG, pickupOnPath: process.env.PICK !== '0' });
  const act = (a: Action) => (s = applyAction(s, a));
  act({ type: 'START_GAME' });
  while (s.phase === 'capture') {
    const c = s.capture!;
    if (c.stage === 'reveal') act({ type: 'END_REVEAL' });
    else if (c.stage === 'answer') act({ type: 'SUBMIT_ANSWER', player: c.currentPlayer, answer: chooseCaptureCell(s, 'normal') });
    else act({ type: 'ACK_CAPTURE_RESULT' });
  }
  act({ type: 'BEGIN_PLACEMENT' });
  for (const p of ['P1', 'P2'] as PlayerId[]) {
    act({ type: 'START_PLACING', player: p });
    for (const { item, pos } of choosePlacement(s, p)) act({ type: 'PLACE_ITEM', player: p, item, pos });
    act({ type: 'CONFIRM_PLACEMENT', player: p });
  }
  act({ type: 'START_BATTLE' });
  while (s.phase === 'battle') {
    const b = s.battle!;
    const k = kinds[b.current];
    if (k === 'random') {
      const mv = legalMoves(b, b.current, s.config);
      if (!mv.length) act({ type: 'PASS', player: b.current });
      else act({ type: 'MOVE', player: b.current, uid: mv[Math.floor(Math.random() * mv.length)] });
    } else {
      const t = performance.now();
      act(chooseBattleAction(s, k as CpuLevel));
      ms += performance.now() - t; moves++;
    }
  }
  const w = s.result!.winner; res[w ?? 'draw']++; reasons[s.result!.reason] = (reasons[s.result!.reason] ?? 0) + 1;
}
console.log(kinds, res, reasons, `平均思考 ${(ms / Math.max(1, moves)).toFixed(1)}ms 最大は別途`);
