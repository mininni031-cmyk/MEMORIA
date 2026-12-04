import { useEffect, useState, type ReactNode } from 'react';

/** 設計解像度（この大きさで画面を組み、ウィンドウに合わせて丸ごと拡大縮小する） */
export const DESIGN_W = 1600;
export const DESIGN_H = 900;

function fit() {
  return Math.min(window.innerWidth / DESIGN_W, window.innerHeight / DESIGN_H);
}

/**
 * ゲーム画面を 1600×900 の固定比率で描き、ウィンドウに収まるよう縮尺する。
 * どの画面サイズでも盤面・陣営・HUDの比率（バランス）が変わらない。
 */
export function ScaledViewport({ children }: { children: ReactNode }) {
  const [scale, setScale] = useState(fit);
  useEffect(() => {
    const onResize = () => setScale(fit());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return (
    <div className="viewport">
      <div
        className="viewport__screen"
        style={{ width: DESIGN_W, height: DESIGN_H, transform: `translate(-50%, -50%) scale(${scale})` }}
      >
        {children}
      </div>
    </div>
  );
}
