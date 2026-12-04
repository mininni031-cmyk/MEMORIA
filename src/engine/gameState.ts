import type { Action, GameConfig, GameState } from '../types/game';
import { GAME_CONFIG } from '../data/gameConfig';
import { ackCaptureResult, captureTimeout, endReveal, startCaptureRank, submitAnswer } from './capture';
import { confirmPlacement, initPlacement, placeItem, removeItem, startPlacing } from './placement';
import { applyMove, applyPass, initBattle } from './battle';
import { GameError } from './errors';

export { GameError } from './errors';

export function createInitialState(seed: number, config: GameConfig = GAME_CONFIG, matchNumber = 1): GameState {
  return {
    phase: 'title',
    config,
    rngState: seed >>> 0,
    teams: { P1: [], P2: [] },
    capture: null,
    placement: null,
    battle: null,
    result: null,
    matchNumber,
  };
}

/**
 * 唯一の状態遷移関数（純粋関数）。
 * プレイヤー操作・タイマー満了はすべて Action として渡す。
 * 不正な操作は GameError を投げ、状態は変化しない。
 */
export function applyAction(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'START_GAME':
      if (state.phase !== 'title') throw new GameError('タイトル画面ではありません');
      return startCaptureRank(state, 0);
    case 'END_REVEAL':
      return endReveal(state);
    case 'SUBMIT_ANSWER':
      return submitAnswer(state, action.player, action.defId, action.answer);
    case 'CAPTURE_TIMEOUT':
      return captureTimeout(state, action.player, action.defId ?? null);
    case 'ACK_CAPTURE_RESULT':
      return ackCaptureResult(state);
    case 'BEGIN_PLACEMENT':
      return initPlacement(state);
    case 'START_PLACING':
      return startPlacing(state, action.player);
    case 'PLACE_ITEM':
      return placeItem(state, action.player, action.item, action.pos);
    case 'REMOVE_ITEM':
      return removeItem(state, action.player, action.item);
    case 'CONFIRM_PLACEMENT':
      return confirmPlacement(state, action.player);
    case 'START_BATTLE':
      return initBattle(state);
    case 'MOVE':
      return applyMove(state, action.player, action.uid);
    case 'PASS':
      return applyPass(state, action.player);
    case 'REMATCH':
      if (state.phase !== 'result') throw new GameError('対戦が終了していません');
      // 再戦：設定は維持し、それ以外を完全に初期化してランク1から
      return startCaptureRank(createInitialState(action.seed, state.config, state.matchNumber + 1), 0);
    default: {
      const never: never = action;
      throw new GameError(`未知のアクション: ${JSON.stringify(never)}`);
    }
  }
}

/** シードとアクション列から状態を再現する（リプレイ・オンライン同期用） */
export function replay(seed: number, actions: Action[], config: GameConfig = GAME_CONFIG): GameState {
  return actions.reduce(applyAction, createInitialState(seed, config));
}
