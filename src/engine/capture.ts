import type { CaptureResult, CaptureState, Coord, GameState, PlayerId, Rank } from '../types/game';
import { getMonster, monstersOfRank } from '../data/monsters';
import { randomInt, shuffle } from './rng';
import { GameError, otherPlayer } from './errors';
import { sameCoord, traceRoute } from './movement';

/** ランクindexごとの捕獲開始プレイヤー（ランクごとに交代） */
export function captureStarter(state: GameState, rankIndex: number): PlayerId {
  const first = state.config.captureFirstPlayer;
  return rankIndex % 2 === 0 ? first : otherPlayer(first);
}

/** ランクの記憶・捕獲フェーズを開始（公開ステージ） */
export function startCaptureRank(state: GameState, rankIndex: number): GameState {
  const rank = state.config.ranks[rankIndex] as Rank;
  const pool = monstersOfRank(rank).map((m) => m.id);
  let rng = state.rngState;
  let candidates: string[];
  // ランク1は全4種、ランク2〜5は登録候補から重複なしで抽出（試作では全4種、順番のみランダム）
  [candidates, rng] = shuffle(pool, rng);
  if (rank !== 1) candidates = candidates.slice(0, state.config.candidatesPerRank);
  candidates = candidates.slice(0, state.config.captureSlots.length);

  const starter = captureStarter(state, rankIndex);
  const capture: CaptureState = {
    rank,
    candidates,
    remaining: candidates.slice(),
    target: null,
    stage: 'reveal',
    currentPlayer: starter,
    starter,
    capturedBy: { P1: null, P2: null },
    failuresOnTarget: 0,
    lastResult: null,
  };
  return { ...state, phase: 'capture', rngState: rng, capture };
}

function requireCapture(state: GameState): CaptureState {
  if (state.phase !== 'capture' || !state.capture) throw new GameError('捕獲フェーズではありません');
  return state.capture;
}

function pickTarget(remaining: string[], rng: number): [string, number] {
  const [i, s] = randomInt(rng, remaining.length);
  return [remaining[i], s];
}

/** 公開（記憶時間）終了 → 伏せて最初の対象を提示 */
export function endReveal(state: GameState): GameState {
  const cap = requireCapture(state);
  if (cap.stage !== 'reveal') throw new GameError('公開中ではありません');
  const [target, rng] = pickTarget(cap.remaining, state.rngState);
  return {
    ...state,
    rngState: rng,
    capture: { ...cap, stage: 'answer', target, currentPlayer: cap.starter, failuresOnTarget: 0 },
  };
}

/**
 * 草むらに隠れた魔獣の移動経路（中央の公開マスから、固有の経路どおりに1マスずつ）。
 * 捕獲フェーズでは「上＝前」（P1視点）で動く。盤の端はループする。
 */
export function captureRoute(state: GameState, defId: string): Coord[] {
  const cap = state.capture;
  if (!cap) throw new GameError('捕獲フェーズではありません');
  const i = cap.candidates.indexOf(defId);
  if (i < 0) throw new GameError('このランクの候補ではありません');
  return traceRoute(state.config.captureSlots[i], getMonster(defId).path, 'P1', state.config.boardSize);
}

export function captureLanding(state: GameState, defId: string): Coord {
  const r = captureRoute(state, defId);
  return r[r.length - 1];
}

/** 回答（answer は着地点だと思う草むらのマス）。timeout は回答なしの失敗 */
export function submitAnswer(state: GameState, player: PlayerId, answer: Coord | null): GameState {
  const cap = requireCapture(state);
  if (cap.stage !== 'answer' || !cap.target) throw new GameError('回答受付中ではありません');
  if (player !== cap.currentPlayer) throw new GameError('手番ではありません');
  if (cap.capturedBy[player]) throw new GameError('このランクは捕獲済みです');

  const target = cap.target;
  const landing = captureLanding(state, target);
  const correct = answer !== null && sameCoord(answer, landing);

  if (correct) {
    const result: CaptureResult = { kind: 'correct', player, defId: target, landing };
    return {
      ...state,
      teams: { ...state.teams, [player]: [...state.teams[player], target] },
      capture: {
        ...cap,
        stage: 'feedback',
        capturedBy: { ...cap.capturedBy, [player]: target },
        remaining: cap.remaining.filter((id) => id !== target),
        target: null,
        failuresOnTarget: 0,
        lastResult: result,
      },
    };
  }

  const failures = cap.failuresOnTarget + 1;
  const result: CaptureResult = {
    kind: answer === null ? 'timeout' : 'wrong',
    player,
    defId: target,
    answer: answer ?? undefined,
    landing,
  };
  let next: CaptureState = { ...cap, stage: 'feedback', failuresOnTarget: failures, lastResult: result };
  let teams = state.teams;
  let rng = state.rngState;

  // 同一対象への失敗が上限に達した → 未捕獲プレイヤーへ残り候補からランダム付与
  if (failures >= state.config.maxCaptureFailures) {
    const grants: { player: PlayerId; defId: string }[] = [];
    let remaining = cap.remaining.slice();
    const capturedBy = { ...cap.capturedBy };
    const order: PlayerId[] = [player, otherPlayer(player)];
    for (const p of order) {
      if (capturedBy[p]) continue;
      let pick: string;
      [pick, rng] = pickTarget(remaining, rng);
      remaining = remaining.filter((id) => id !== pick);
      capturedBy[p] = pick;
      teams = { ...teams, [p]: [...teams[p], pick] };
      grants.push({ player: p, defId: pick });
    }
    next = { ...next, capturedBy, remaining, target: null, lastResult: { ...result, grants } };
  }

  return { ...state, rngState: rng, teams, capture: next };
}

export function captureTimeout(state: GameState, player: PlayerId): GameState {
  return submitAnswer(state, player, null);
}

export function isRankComplete(cap: CaptureState): boolean {
  return !!cap.capturedBy.P1 && !!cap.capturedBy.P2;
}

/** 結果表示の確認 → 次の回答者へ／次のランクへ／チーム編成完了へ */
export function ackCaptureResult(state: GameState): GameState {
  const cap = requireCapture(state);
  if (cap.stage !== 'feedback' || !cap.lastResult) throw new GameError('結果表示中ではありません');

  if (isRankComplete(cap)) {
    // 残りの候補は取り除く
    const rankIndex = state.config.ranks.indexOf(cap.rank);
    if (rankIndex + 1 < state.config.ranks.length) return startCaptureRank(state, rankIndex + 1);
    return { ...state, phase: 'teamComplete', capture: { ...cap, stage: 'done', remaining: [] } };
  }

  const last = cap.lastResult;
  const opp = otherPlayer(last.player);
  if (last.kind === 'correct') {
    // 捕獲したプレイヤーはこのランク終了 → 相手に新しい伏せモンスターを提示
    const [target, rng] = pickTarget(cap.remaining, state.rngState);
    return {
      ...state,
      rngState: rng,
      capture: { ...cap, stage: 'answer', currentPlayer: opp, target, failuresOnTarget: 0, lastResult: null },
    };
  }
  // 不正解・時間切れ → 相手に手番（相手が捕獲済みなら同じプレイヤーが続行）。対象は同じまま
  const nextPlayer = cap.capturedBy[opp] ? last.player : opp;
  return { ...state, capture: { ...cap, stage: 'answer', currentPlayer: nextPlayer, lastResult: null } };
}
