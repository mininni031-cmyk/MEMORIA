// ランダム対戦シミュレーション（バランス確認用）
//   npx vite-node scripts/simulate.ts [試合数] [carry:on|off]
// 捕獲は先頭の候補を必ず当て、配置はランダム。手は「勝てる手があれば指す、なければランダム」。
import type { Action, GameState, PlayerId } from '../src/types/game';
import { applyAction, createInitialState } from '../src/engine/gameState';
import { GAME_CONFIG } from '../src/data/gameConfig';
import { getMonster } from '../src/data/monsters';
import { captureLanding } from '../src/engine/capture';
import { suggestPlacement } from '../src/engine/placement';
import { legalMoves } from '../src/engine/collision';

const N = Number(process.argv[2] ?? 1000);
const carry = (process.argv[3] ?? 'on') !== 'off';
const cfg = { ...GAME_CONFIG, allowCarry: carry };
const stats = { P1: 0, P2: 0, draw: 0, reasons: {} as Record<string, number>, turns: 0, carries: 0, horizWins: 0 };
let rnd = 12345;
const rand = () => (rnd = (rnd * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const horizontal = (defId: string) => /^[LR]+$/.test(getMonster(defId).path);

for (let g = 0; g < N; g++) {
  let s: GameState = createInitialState(g + 1, cfg);
  const act = (a: Action) => (s = applyAction(s, a));
  act({ type: 'START_GAME' });
  while (s.phase === 'capture') {
    const c = s.capture!;
    if (c.stage === 'reveal') act({ type: 'END_REVEAL' });
    else if (c.stage === 'answer') act({ type: 'SUBMIT_ANSWER', player: c.currentPlayer, answer: captureLanding(s, c.remaining[Math.floor(rand() * c.remaining.length)]) });
    else act({ type: 'ACK_CAPTURE_RESULT' });
  }
  act({ type: 'BEGIN_PLACEMENT' });
  for (const p of ['P1', 'P2'] as PlayerId[]) {
    act({ type: 'START_PLACING', player: p });
    for (const { item, pos } of suggestPlacement(p, s.teams[p], s.config, Math.floor(rand() * 1e9))) act({ type: 'PLACE_ITEM', player: p, item, pos });
    act({ type: 'CONFIRM_PLACEMENT', player: p });
  }
  act({ type: 'START_BATTLE' });
  while (s.phase === 'battle') {
    const b = s.battle!;
    const moves = legalMoves(b, b.current, s.config);
    if (!moves.length) { act({ type: 'PASS', player: b.current }); continue; }
    const win = moves.find((uid) => applyAction(s, { type: 'MOVE', player: b.current, uid }).result?.winner === b.current);
    act({ type: 'MOVE', player: b.current, uid: win ?? moves[Math.floor(rand() * moves.length)] });
    if (s.battle!.lastMove?.outcome === 'carry') stats.carries++;
  }
  const r = s.result!;
  if (r.winner) {
    stats[r.winner]++;
    const lm = s.battle!.lastMove!;
    const winnerPiece = s.battle!.pieces.find((p) => p.uid === lm.uid)!;
    if (horizontal(winnerPiece.defId)) stats.horizWins++;
  } else stats.draw++;
  stats.reasons[r.reason] = (stats.reasons[r.reason] ?? 0) + 1;
  stats.turns += s.battle!.turnCount;
}
const pct = (n: number) => `${((n / N) * 100).toFixed(1)}%`;
console.log(`背負い=${carry ? 'あり' : 'なし'} games=${N}`);
console.log(`P1勝=${pct(stats.P1)} P2勝=${pct(stats.P2)} 引分=${pct(stats.draw)} 平均手数=${(stats.turns / N).toFixed(1)}`);
console.log(`終了理由`, stats.reasons, `背負い回数/試合=${(stats.carries / N).toFixed(1)} 横移動の魔獣が旗を取った=${stats.horizWins}回`);
