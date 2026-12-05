import { createContext, useContext } from 'react';
import type { PlayerId } from '../types/game';
import { getMonster } from '../data/monsters';
import { toScreenPath } from '../engine/movement';
import { monsterImage } from './assetRegistry';
import { MovementCard } from './MovementCard';

export interface MonsterProps {
  defId: string;
  /** 所有者。null = 未所有（捕獲フェーズ）→ P1視点で表示 */
  owner: PlayerId | null;
  /** 頭上に移動カードを表示 */
  showCard?: boolean;
  faceDown?: boolean;
  stunned?: boolean;
  selected?: boolean;
  /** 盤上表示（コンパクト）か一覧表示か */
  variant?: 'board' | 'panel' | 'large';
  showName?: boolean;
}

/** 盤を上下反転して見ているとき true（紅の陣側から見るオンライン対戦） */
export const FlipContext = createContext(false);

/**
 * モンスター表示。画像が無い場合は仮の図形（所有者色の丸＋ランク＋前方向マーカー）。
 * 前方向：P1=上、P2=下（P2はカードも180度回転済みの絶対方向で描画）
 */
export function Monster({
  defId,
  owner,
  showCard = false,
  faceDown = false,
  stunned = false,
  selected = false,
  variant = 'board',
  showName = false,
}: MonsterProps) {
  const def = getMonster(defId);
  const flipped = useContext(FlipContext);
  const realOwner: PlayerId = owner ?? 'P1';
  // 反転表示では、向き・カードも画面に合わせて180度回す
  const viewOwner: PlayerId = flipped ? (realOwner === 'P1' ? 'P2' : 'P1') : realOwner;
  const ownerClass = owner ? `monster--${owner.toLowerCase()}` : 'monster--neutral';
  const cls = ['monster', `monster--${variant}`, ownerClass, selected && 'is-selected', stunned && 'is-stunned', faceDown && 'is-facedown']
    .filter(Boolean)
    .join(' ');

  if (faceDown) {
    return (
      <div className={cls} data-monster-id="hidden">
        <div className="monster__back" aria-label="伏せ札"><span aria-hidden="true" /></div>
      </div>
    );
  }

  const src = monsterImage(def);
  return (
    <div className={cls} data-monster-id={def.id} data-facing={viewOwner === 'P1' ? 'up' : 'down'} title={def.name}>
      {showCard && (
        <div className="monster__card">
          <MovementCard screenPath={toScreenPath(def.path, viewOwner)} size="100%" />
        </div>
      )}
      <div className="monster__body">
        {src ? (
          <img className="monster__img" src={src} alt={def.name} draggable={false} />
        ) : (
          <div className="monster__placeholder">
            <span className="monster__facing">{viewOwner === 'P1' ? '▲' : '▼'}</span>
            <span className="monster__rank">{def.rank}</span>
          </div>
        )}
        {stunned && <span className="monster__stun" aria-label="行動不可">封</span>}
      </div>
      {showName && <div className="monster__name">{def.name}</div>}
    </div>
  );
}
