// ルール案の比較: AURA=手数 MIRROR=1 npx vite-node scripts/rule-bench.ts 試合数
import type { Action, GameState, PlayerId } from '../src/types/game';
import { GAME_CONFIG } from '../src/data/gameConfig';
import { applyAction, createInitialState } from '../src/engine/gameState';
import { chooseBattleAction, chooseCaptureCell, choosePlacement } from '../src/ai/cpu';
const N = Number(process.argv[2] ?? 100);
const cfg = { ...GAME_CONFIG, flagAuraTurn: process.env.AURA ? Number(process.env.AURA) : null, allowMirror: process.env.MIRROR === '1' };
const reasons: Record<string, number> = {}; const lens: number[] = []; let reach100 = 0;
for (let g = 0; g < N; g++) {
  let s: GameState = createInitialState(g * 13 + 7, cfg);
  const act = (a: Action) => (s = applyAction(s, a));
  act({ type: 'START_GAME' });
  while (s.phase === 'capture') { const c = s.capture!; if (c.stage === 'reveal') act({ type: 'END_REVEAL' }); else if (c.stage === 'answer') act({ type: 'SUBMIT_ANSWER', player: c.currentPlayer, answer: chooseCaptureCell(s, 'normal') }); else act({ type: 'ACK_CAPTURE_RESULT' }); }
  act({ type: 'BEGIN_PLACEMENT' });
  for (const p of ['P1', 'P2'] as PlayerId[]) { act({ type: 'START_PLACING', player: p }); for (const { item, pos } of choosePlacement(s, p)) act({ type: 'PLACE_ITEM', player: p, item, pos }); act({ type: 'CONFIRM_PLACEMENT', player: p }); }
  act({ type: 'START_BATTLE' });
  while (s.phase === 'battle') act(chooseBattleAction(s, 'normal'));
  reasons[s.result!.reason] = (reasons[s.result!.reason] ?? 0) + 1;
  lens.push(s.battle!.turnCount); if (s.battle!.turnCount >= 100) reach100++;
}
lens.sort((a, b) => a - b);
console.log(`AURA=${cfg.flagAuraTurn} MIRROR=${cfg.allowMirror}`, reasons, `平均${(lens.reduce((a, b) => a + b, 0) / N).toFixed(0)}手 中央${lens[N >> 1]}手 100手到達${reach100}/${N}`);
