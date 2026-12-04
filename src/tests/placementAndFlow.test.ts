import { describe, expect, it } from 'vitest';
import type { Action, GameState, PlayerId } from '../types/game';
import { applyAction, createInitialState, GameError, replay } from '../engine/gameState';
import { captureLanding } from '../engine/capture';
import { FLAG_ITEM, suggestPlacement } from '../engine/placement';

/** 捕獲を全問正解で終わらせ、アクション列も記録する */
function playToTeamComplete(seed: number): { state: GameState; actions: Action[] } {
  const actions: Action[] = [];
  let s = createInitialState(seed);
  const act = (a: Action) => {
    actions.push(a);
    s = applyAction(s, a);
  };
  act({ type: 'START_GAME' });
  while (s.phase === 'capture') {
    const c = s.capture!;
    if (c.stage === 'reveal') act({ type: 'END_REVEAL' });
    else if (c.stage === 'answer')
      act({ type: 'SUBMIT_ANSWER', player: c.currentPlayer, defId: c.remaining[0], answer: captureLanding(s, c.remaining[0]) });
    else act({ type: 'ACK_CAPTURE_RESULT' });
  }
  return { state: s, actions };
}

function placeAll(s: GameState, player: PlayerId, actions: Action[]): GameState {
  const act = (a: Action) => {
    actions.push(a);
    s = applyAction(s, a);
  };
  act({ type: 'START_PLACING', player });
  for (const { item, pos } of suggestPlacement(player, s.teams[player], s.config, player === 'P1' ? 11 : 22)) {
    act({ type: 'PLACE_ITEM', player, item, pos });
  }
  act({ type: 'CONFIRM_PLACEMENT', player });
  return s;
}

describe('初期配置フェーズ', () => {
  const ready = () => applyAction(playToTeamComplete(3).state, { type: 'BEGIN_PLACEMENT' });

  it('受け渡し画面 → 配置。旗は配置範囲内の任意マスに置ける', () => {
    let s = ready();
    expect(s.placement!.stage).toBe('handoff');
    s = applyAction(s, { type: 'START_PLACING', player: 'P1' });
    for (const pos of [{ x: 0, y: 7 }, { x: 8, y: 8 }, { x: 4, y: 7 }]) {
      s = applyAction(s, { type: 'PLACE_ITEM', player: 'P1', item: FLAG_ITEM, pos });
      expect(s.placement!.drafts.P1.flag).toEqual(pos);
    }
    expect(() => applyAction(s, { type: 'PLACE_ITEM', player: 'P1', item: FLAG_ITEM, pos: { x: 4, y: 6 } })).toThrow(
      GameError,
    );
  });

  it('旗とモンスター・モンスター同士の重複配置を禁止', () => {
    let s = applyAction(ready(), { type: 'START_PLACING', player: 'P1' });
    const [m1, m2] = s.teams.P1;
    s = applyAction(s, { type: 'PLACE_ITEM', player: 'P1', item: FLAG_ITEM, pos: { x: 2, y: 8 } });
    expect(() => applyAction(s, { type: 'PLACE_ITEM', player: 'P1', item: m1, pos: { x: 2, y: 8 } })).toThrow(
      GameError,
    );
    s = applyAction(s, { type: 'PLACE_ITEM', player: 'P1', item: m1, pos: { x: 3, y: 8 } });
    expect(() => applyAction(s, { type: 'PLACE_ITEM', player: 'P1', item: m2, pos: { x: 3, y: 8 } })).toThrow(
      GameError,
    );
    expect(() => applyAction(s, { type: 'PLACE_ITEM', player: 'P1', item: FLAG_ITEM, pos: { x: 3, y: 8 } })).toThrow(
      GameError,
    );
  });

  it('全駒配置前は確定不可。P1確定中はP2は配置操作できない', () => {
    const s = applyAction(ready(), { type: 'START_PLACING', player: 'P1' });
    expect(() => applyAction(s, { type: 'CONFIRM_PLACEMENT', player: 'P1' })).toThrow(GameError);
    expect(() =>
      applyAction(s, { type: 'PLACE_ITEM', player: 'P2', item: FLAG_ITEM, pos: { x: 0, y: 0 } }),
    ).toThrow(GameError);
  });
});

describe('ゲーム全体の流れ', () => {
  function fullSetup(seed: number) {
    const { state, actions } = playToTeamComplete(seed);
    let s = state;
    actions.push({ type: 'BEGIN_PLACEMENT' });
    s = applyAction(s, { type: 'BEGIN_PLACEMENT' });
    s = placeAll(s, 'P1', actions);
    expect(s.placement!.stage).toBe('handoff');
    expect(s.placement!.current).toBe('P2');
    s = placeAll(s, 'P2', actions);
    expect(s.placement!.stage).toBe('reveal');
    actions.push({ type: 'START_BATTLE' });
    s = applyAction(s, { type: 'START_BATTLE' });
    return { s, actions };
  }

  it('配置→バトル開始：旗・モンスター5体ずつ、P1から', () => {
    const { s } = fullSetup(5);
    expect(s.phase).toBe('battle');
    expect(s.battle!.pieces).toHaveLength(10);
    expect(s.battle!.current).toBe('P1');
    for (const p of s.battle!.pieces) {
      expect(s.config.placementRows[p.owner]).toContain(p.pos.y);
    }
  });

  it('アクション列から状態を完全再現できる（オンライン対応の前提）', () => {
    const { s, actions } = fullSetup(9);
    const replayed = replay(9, actions);
    expect(replayed).toEqual(s);
  });

  it('再戦で状態が初期化される（設定は維持、ランク1から）', () => {
    let { s } = fullSetup(13);
    // 合法手を順に打って決着させる（最大手数で必ず終わる）
    let guard = 0;
    while (s.phase === 'battle' && guard++ < 500) {
      const b = s.battle!;
      const uid = b.pieces.find(
        (p) => p.owner === b.current && (() => { try { applyAction(s, { type: 'MOVE', player: b.current, uid: p.uid }); return true; } catch { return false; } })(),
      )?.uid;
      s = uid ? applyAction(s, { type: 'MOVE', player: b.current, uid }) : applyAction(s, { type: 'PASS', player: b.current });
    }
    expect(s.phase).toBe('result');
    expect(s.result).not.toBeNull();
    expect(() => applyAction(s, { type: 'MOVE', player: 'P1', uid: 'x' })).toThrow(GameError);

    const re = applyAction(s, { type: 'REMATCH', seed: 99 });
    expect(re.phase).toBe('capture');
    expect(re.capture!.rank).toBe(1);
    expect(re.teams).toEqual({ P1: [], P2: [] });
    expect(re.battle).toBeNull();
    expect(re.placement).toBeNull();
    expect(re.result).toBeNull();
    expect(re.matchNumber).toBe(2);
    expect(re.config).toEqual(s.config);
  });
});
