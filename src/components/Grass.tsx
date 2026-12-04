import { resolveAsset } from './assetRegistry';

/**
 * 草むら（捕獲フェーズで魔獣が隠れるマス）。
 * assets/icons/grass.png があればそれを使い、無ければSVGの仮の草を描く。
 */
export function Grass({ rustle = false, variant = 0 }: { rustle?: boolean; variant?: number }) {
  const src = resolveAsset('assets/icons/grass.png');
  const flip = variant % 2 === 1;
  return (
    <div className={`grass ${rustle ? 'is-rustling' : ''}`} style={{ animationDelay: `${(variant % 5) * 0.07}s` }}>
      {src ? (
        <img className="grass__img" src={src} alt="" draggable={false} style={flip ? { transform: 'scaleX(-1)' } : undefined} />
      ) : (
        <svg className="grass__svg" viewBox="0 0 100 100" aria-hidden="true" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
          <ellipse cx="50" cy="86" rx="40" ry="9" fill="rgba(40,60,20,.35)" />
          <path d="M14 88 C18 60 22 44 30 30 C30 52 32 70 36 88Z" fill="#5d7a2c" />
          <path d="M26 88 C30 56 40 36 52 18 C46 46 46 68 48 88Z" fill="#6f8d34" />
          <path d="M42 88 C46 60 56 40 72 26 C64 50 62 70 62 88Z" fill="#67822f" />
          <path d="M58 88 C64 64 74 50 88 42 C80 60 78 74 78 88Z" fill="#7c983c" />
          <path d="M34 88 C36 70 40 60 46 50 C46 64 46 76 48 88Z" fill="#98ad55" />
          <path d="M64 88 C66 74 70 66 76 60 C74 70 74 80 74 88Z" fill="#98ad55" />
        </svg>
      )}
    </div>
  );
}
