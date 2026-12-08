import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

/** 設計解像度（この大きさで画面を組み、ウィンドウに合わせて丸ごと拡大縮小する） */
export const DESIGN_W = 1600;
export const DESIGN_H = 900;
/** 縦長（スマホ縦持ち・ショート動画）用の設計解像度 */
export const TALL_W = 900;
export const TALL_H = 1600;

export type Layout = 'wide' | 'tall';
export const LayoutContext = createContext<Layout>('wide');
export const useLayout = () => useContext(LayoutContext);

/** ?layout=tall / wide で固定できる（録画用）。それ以外は画面の縦横比で自動 */
const FORCED = new URLSearchParams(window.location.search).get('layout');

function measure(): { layout: Layout; scale: number } {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const layout: Layout = FORCED === 'tall' || FORCED === 'wide' ? FORCED : w / h < 0.8 ? 'tall' : 'wide';
  const [dw, dh] = layout === 'tall' ? [TALL_W, TALL_H] : [DESIGN_W, DESIGN_H];
  return { layout, scale: Math.min(w / dw, h / dh) };
}

/**
 * ゲーム画面を固定比率（横 1600×900 ／ 縦 900×1600）で描き、ウィンドウに収まるよう縮尺する。
 * 縦長の画面（スマホ縦持ち）では縦レイアウトに切り替わる。
 */
export function ScaledViewport({ children }: { children: ReactNode }) {
  const [m, setM] = useState(measure);
  useEffect(() => {
    const onResize = () => setM(measure());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);
  const [w, h] = m.layout === 'tall' ? [TALL_W, TALL_H] : [DESIGN_W, DESIGN_H];
  return (
    <LayoutContext.Provider value={m.layout}>
      <div className={`viewport is-${m.layout}`}>
        <div className="viewport__screen" style={{ width: w, height: h, transform: `translate(-50%, -50%) scale(${m.scale})` }}>
          {children}
        </div>
      </div>
    </LayoutContext.Provider>
  );
}
