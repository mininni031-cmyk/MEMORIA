import type { PlayerId } from '../types/game';
import { flagImage } from './assetRegistry';

export function Flag({ owner }: { owner: PlayerId }) {
  const src = flagImage(owner);
  return (
    <div className={`flag flag--${owner.toLowerCase()}`} data-flag={owner}>
      {src ? (
        <img className="flag__img" src={src} alt={`${owner}の旗`} draggable={false} />
      ) : (
        <svg viewBox="0 0 10 10" className="flag__placeholder" aria-label={`${owner}の旗`}>
          <line x1="2.5" y1="1" x2="2.5" y2="9.2" stroke="var(--flag-pole)" strokeWidth="0.7" />
          <path d="M3 1.2 L8.6 3 L3 4.9 z" fill="currentColor" />
        </svg>
      )}
    </div>
  );
}
