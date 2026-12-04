import type { Coord, GameConfig, GameState, PlacementDraft, PlacementState, PlayerId } from '../types/game';
import { GameError, otherPlayer } from './errors';
import { sameCoord } from './movement';
import { shuffle } from './rng';

export const FLAG_ITEM = 'flag';

function emptyDraft(team: string[]): PlacementDraft {
  return { flag: null, monsters: Object.fromEntries(team.map((id) => [id, null])) };
}

export function initPlacement(state: GameState): GameState {
  if (state.phase !== 'teamComplete') throw new GameError('チーム編成が完了していません');
  const placement: PlacementState = {
    current: 'P1',
    stage: 'handoff',
    drafts: { P1: emptyDraft(state.teams.P1), P2: emptyDraft(state.teams.P2) },
    confirmed: { P1: false, P2: false },
  };
  return { ...state, phase: 'placement', placement };
}

export function isInPlacementZone(player: PlayerId, pos: Coord, config: GameConfig): boolean {
  return (
    pos.x >= 0 &&
    pos.x < config.boardSize &&
    config.placementRows[player].includes(pos.y)
  );
}

/** draft 内でそのマスを使っているアイテム（無ければ null） */
export function itemAt(draft: PlacementDraft, pos: Coord): string | null {
  if (sameCoord(draft.flag, pos)) return FLAG_ITEM;
  for (const [id, p] of Object.entries(draft.monsters)) if (sameCoord(p, pos)) return id;
  return null;
}

export function isDraftComplete(draft: PlacementDraft): boolean {
  return !!draft.flag && Object.values(draft.monsters).every((p) => p !== null);
}

function requirePlacing(state: GameState, player: PlayerId): PlacementState {
  const pl = state.placement;
  if (state.phase !== 'placement' || !pl) throw new GameError('配置フェーズではありません');
  if (pl.stage !== 'placing' || pl.current !== player) throw new GameError('配置の手番ではありません');
  if (pl.confirmed[player]) throw new GameError('配置は確定済みです');
  return pl;
}

export function startPlacing(state: GameState, player: PlayerId): GameState {
  const pl = state.placement;
  if (state.phase !== 'placement' || !pl || pl.stage !== 'handoff' || pl.current !== player) {
    throw new GameError('受け渡し画面ではありません');
  }
  return { ...state, placement: { ...pl, stage: 'placing' } };
}

export function placeItem(state: GameState, player: PlayerId, item: string, pos: Coord): GameState {
  const pl = requirePlacing(state, player);
  const draft = pl.drafts[player];
  if (item !== FLAG_ITEM && !(item in draft.monsters)) throw new GameError('チームにいないモンスターです');
  if (!isInPlacementZone(player, pos, state.config)) throw new GameError('配置範囲外です');
  const occupant = itemAt(draft, pos);
  if (occupant && occupant !== item) throw new GameError('同じマスに複数の駒は置けません');

  const next: PlacementDraft =
    item === FLAG_ITEM
      ? { ...draft, flag: { ...pos } }
      : { ...draft, monsters: { ...draft.monsters, [item]: { ...pos } } };
  return { ...state, placement: { ...pl, drafts: { ...pl.drafts, [player]: next } } };
}

export function removeItem(state: GameState, player: PlayerId, item: string): GameState {
  const pl = requirePlacing(state, player);
  const draft = pl.drafts[player];
  const next: PlacementDraft =
    item === FLAG_ITEM ? { ...draft, flag: null } : { ...draft, monsters: { ...draft.monsters, [item]: null } };
  return { ...state, placement: { ...pl, drafts: { ...pl.drafts, [player]: next } } };
}

export function confirmPlacement(state: GameState, player: PlayerId): GameState {
  const pl = requirePlacing(state, player);
  if (!isDraftComplete(pl.drafts[player])) throw new GameError('旗1本とモンスター5体をすべて配置してください');
  const confirmed = { ...pl.confirmed, [player]: true };
  const other = otherPlayer(player);
  if (!confirmed[other]) {
    return { ...state, placement: { ...pl, confirmed, current: other, stage: 'handoff' } };
  }
  return { ...state, placement: { ...pl, confirmed, stage: 'reveal' } };
}

/** おまかせ配置（UI補助）：配置範囲からランダムに6マス選ぶ。ゲームルールではない */
export function suggestPlacement(
  player: PlayerId,
  team: string[],
  config: GameConfig,
  seed: number,
): { item: string; pos: Coord }[] {
  const cells: Coord[] = [];
  for (const y of config.placementRows[player]) for (let x = 0; x < config.boardSize; x++) cells.push({ x, y });
  const [shuffled] = shuffle(cells, seed);
  return [FLAG_ITEM, ...team].map((item, i) => ({ item, pos: shuffled[i] }));
}
