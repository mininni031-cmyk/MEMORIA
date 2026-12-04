import { useEffect, useRef, useState } from 'react';
import type { PlayerId } from '../types/game';
import { getMonster } from '../data/monsters';
import { describePattern } from '../engine/patterns';
import { Monster } from './Monster';

export const PLAYER_LABEL: Record<PlayerId, string> = { P1: 'P1（青）', P2: 'P2（赤）' };

export function PlayerTag({ player }: { player: PlayerId }) {
  return <span className={`player-tag player-tag--${player.toLowerCase()}`}>{PLAYER_LABEL[player]}</span>;
}

/** 秒カウントダウン。running が true になった時点から計測し、0で onExpire を1回だけ呼ぶ */
export function useCountdown(seconds: number, running: boolean, onExpire: () => void, resetKey: unknown) {
  const [left, setLeft] = useState(seconds);
  const cb = useRef(onExpire);
  cb.current = onExpire;
  useEffect(() => {
    setLeft(seconds);
    if (!running) return;
    const deadline = Date.now() + seconds * 1000;
    let fired = false;
    const id = window.setInterval(() => {
      const ms = deadline - Date.now();
      setLeft(Math.max(0, ms / 1000));
      if (ms <= 0 && !fired) {
        fired = true;
        window.clearInterval(id);
        cb.current();
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [seconds, running, resetKey]);
  return left;
}

export function TimerBar({ left, total }: { left: number; total: number }) {
  return (
    <div className="timer" role="timer" aria-label={`残り${Math.ceil(left)}秒`}>
      <div className="timer__fill" style={{ width: `${(left / total) * 100}%` }} />
      <span className="timer__text">{Math.ceil(left)}秒</span>
    </div>
  );
}

/** 捕獲済みモンスターの常時確認パネル */
export function TeamPanel({ player, team }: { player: PlayerId; team: string[] }) {
  return (
    <section className={`team-panel team-panel--${player.toLowerCase()}`}>
      <h3 className="team-panel__title">
        <PlayerTag player={player} /> チーム {team.length}/5
      </h3>
      <ul className="team-panel__list">
        {team.map((id) => (
          <li key={id} className="team-panel__item">
            <Monster defId={id} owner={player} variant="panel" showCard />
            <div className="team-panel__meta">
              <strong>{getMonster(id).name}</strong>
              <span>
                R{getMonster(id).rank}・{describePattern(getMonster(id).path)}
              </span>
            </div>
          </li>
        ))}
        {team.length === 0 && <li className="team-panel__empty">まだいません</li>}
      </ul>
    </section>
  );
}

export function ErrorToast({ message, onClose }: { message: string | null; onClose: () => void }) {
  if (!message) return null;
  return (
    <div className="toast" role="alert" onClick={onClose}>
      {message}
    </div>
  );
}
