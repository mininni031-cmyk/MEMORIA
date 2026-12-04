import type { Dir } from '../types/game';

const VEC: Record<Dir, [number, number]> = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
const GRID = 6;

export interface MovementCardProps {
  /** 画面上の絶対方向で表した経路（P2は toScreenPath で回転済みを渡す） */
  screenPath: string;
  /** 描画する歩数（アニメーション用）。省略で全体 */
  progress?: number;
  /** 表示サイズ(px or CSS値) */
  size?: number | string;
  className?: string;
  title?: string;
}

/**
 * 移動パターンカード（SVG動的描画）
 * クリーム背景・6×6方眼・紫の丸＝スタート・オレンジ矢印＝経路。矢印先端は最終マスの中心。
 */
export function MovementCard({ screenPath, progress, size = 96, className, title }: MovementCardProps) {
  // 経路上のマス座標（スタート=0,0）
  const pts: [number, number][] = [[0, 0]];
  for (const c of screenPath) {
    const [dx, dy] = VEC[c as Dir];
    const [x, y] = pts[pts.length - 1];
    pts.push([x + dx, y + dy]);
  }
  // 経路全体が収まるように開始位置を調整（中央寄せ）
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs) + 1;
  const h = Math.max(...ys) - Math.min(...ys) + 1;
  const ox = Math.floor((GRID - w) / 2) - Math.min(...xs);
  const oy = Math.floor((GRID - h) / 2) - Math.min(...ys);
  const center = ([x, y]: [number, number]) => [x + ox + 0.5, y + oy + 0.5];

  const steps = progress === undefined ? screenPath.length : Math.max(0, Math.min(progress, screenPath.length));
  const shown = pts.slice(0, steps + 1).map(center);
  const [sx, sy] = center(pts[0]);
  const markerId = `arrow-${screenPath}-${steps}`;

  return (
    <svg
      className={`movement-card ${className ?? ''}`}
      viewBox={`0 0 ${GRID} ${GRID}`}
      width={size}
      height={size}
      role="img"
      aria-label={title ?? `移動パターン ${screenPath}`}
    >
      <defs>
        <marker id={markerId} viewBox="0 0 10 10" refX="10" refY="5" markerWidth="2.6" markerHeight="2.6" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--card-arrow)" />
        </marker>
      </defs>
      <rect x="0" y="0" width={GRID} height={GRID} fill="var(--card-bg)" rx="0.25" />
      {Array.from({ length: GRID + 1 }, (_, i) => (
        <g key={i} stroke="var(--card-grid)" strokeWidth="0.03">
          <line x1={i} y1={0} x2={i} y2={GRID} />
          <line x1={0} y1={i} x2={GRID} y2={i} />
        </g>
      ))}
      {shown.length > 1 && (
        <polyline
          points={shown.map(([x, y]) => `${x},${y}`).join(' ')}
          fill="none"
          stroke="var(--card-arrow)"
          strokeWidth="0.22"
          strokeLinejoin="miter"
          strokeLinecap="butt"
          markerEnd={`url(#${markerId})`}
        />
      )}
      <circle cx={sx} cy={sy} r="0.3" fill="var(--card-start)" />
    </svg>
  );
}
