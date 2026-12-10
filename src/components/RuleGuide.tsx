import { useEffect, useState, type ReactNode } from 'react';
import type { GameConfig } from '../types/game';
import { useLayout } from './ScaledViewport';

/**
 * 戦闘が始まるまで（記憶と捕獲・布陣）の画面に出すルール早見。
 * 最初の1枚は「いまやること」、残りはこの後のバトルのルール。数秒ごとに自動でめくる。
 */

type Page = { kicker: string; title: string; body: ReactNode };

const ROTATE_MS = 8000;

function battlePages(cfg: GameConfig, tall: boolean): Page[] {
  const aura = cfg.flagAuraTurn;
  return [
    {
      kicker: 'この後のバトル 1',
      title: '覚えた動きで戦う',
      body: (
        <>
          捕まえた魔獣は、バトルでも<strong>同じ動き方</strong>で進む。1手番に1体を選び、<strong>ちょうどランクの数</strong>だけ動く。
          {tall && <>自分の魔獣は下の手札に並ぶ。<strong>相手の魔獣はタップ</strong>すると動き方が見える。</>}
        </>
      ),
    },
    {
      kicker: 'この後のバトル 2',
      title: '盤の端はつながっている',
      body: (
        <>
          右へはみ出すと左から、上へはみ出すと下から出てくる。思わぬ方向から旗を狙われることもある。
        </>
      ),
    },
    {
      kicker: 'この後のバトル 3',
      title: '入れ替わる・背負う',
      body: (
        <>
          敵のマスに着地すると<strong>位置が入れ替わり</strong>、押し戻された敵は1手休み。通り道の<strong>味方は1体まで背負って</strong>運べる。
        </>
      ),
    },
    {
      kicker: 'この後のバトル 4',
      title: '相手の旗を奪えば勝ち',
      body:
        aura === null ? (
          <>動き方の最後のマスが相手の旗なら、その瞬間に勝利。</>
        ) : (
          <>
            動きの最後が相手の旗なら勝利。<strong>{aura}手目</strong>からは旗の守りが崩れ、<strong>旗のまわりへの着地</strong>でも勝ちになる。
          </>
        ),
    },
  ];
}

function capturePage(cfg: GameConfig): Page {
  return {
    kicker: 'いまやること',
    title: '記憶と捕獲',
    body: (
      <>
        魔獣の位置と動き方を<strong>{cfg.revealSeconds}秒</strong>で覚え、草むらに隠れた後の<strong>着地マスをタップ</strong>して捕まえる。外れが{cfg.maxCaptureFailures}回たまると、魔獣が自ら仲間に加わる。
      </>
    ),
  };
}

function placementPages(): Page[] {
  return [
    {
      kicker: 'いまやること',
      title: '布陣',
      body: (
        <>
          手前の2列に<strong>旗1本と魔獣5体</strong>を置く。迷ったら「おまかせ配置」でもいい。
        </>
      ),
    },
    {
      kicker: '布陣のコツ',
      title: '旗の通り道をふさぐ',
      body: (
        <>
          敵は<strong>魔獣を通り抜けられない</strong>。旗のまわりに味方を置くと、旗まで届く道が減る。攻めに出る魔獣も残しておこう。
        </>
      ),
    },
  ];
}

export function RuleGuide({ phase, config, paused = false }: { phase: 'capture' | 'placement'; config: GameConfig; paused?: boolean }) {
  const tall = useLayout() === 'tall';
  const pages = [...(phase === 'capture' ? [capturePage(config)] : placementPages()), ...battlePages(config, tall)];
  const [i, setI] = useState(0);
  const [tick, setTick] = useState(0); // 手でめくったら自動送りの時計を戻す

  useEffect(() => {
    if (paused) return;
    const t = window.setTimeout(() => setI((n) => (n + 1) % pages.length), ROTATE_MS);
    return () => window.clearTimeout(t);
  }, [i, tick, paused, pages.length]);

  const go = (n: number) => {
    setI((n + pages.length) % pages.length);
    setTick((t) => t + 1);
  };
  const p = pages[i % pages.length];

  return (
    <section className="rule-guide" aria-label="ルール早見">
      <button type="button" className="rule-guide__page" key={i} onClick={() => go(i + 1)} title="次の説明へ">
        <span className="rule-guide__kicker">{p.kicker}</span>
        <strong className="rule-guide__title">{p.title}</strong>
        <span className="rule-guide__body">{p.body}</span>
      </button>
      <div className="rule-guide__dots" role="tablist">
        {pages.map((_, n) => (
          <button key={n} type="button" role="tab" aria-selected={n === i} aria-label={`${n + 1}枚目`} className={n === i ? 'is-on' : ''} onClick={() => go(n)} />
        ))}
      </div>
    </section>
  );
}
