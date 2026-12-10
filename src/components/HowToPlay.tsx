import { useEffect, useState, type ReactNode } from 'react';
import { getMonster } from '../data/monsters';
import { monsterImage } from './assetRegistry';
import { Flag } from './Flag';
import { Grass } from './Grass';
import { Brand } from './TitleScreen';
import { KeyHint } from './common';

/** 遊び方の説明。タイトルの「遊び方」と、観戦動画の冒頭で使う */

type Cell = { m?: string; owner?: 'P1' | 'P2'; flag?: 'P1' | 'P2'; grass?: boolean; mark?: 'path' | 'land' | 'swap' | 'pick' | 'wrap'; label?: string };

function Mini({ size = 5, cells, caption }: { size?: number; cells: Record<string, Cell>; caption?: string }) {
  const out: ReactNode[] = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const c = cells[`${x},${y}`] ?? {};
      const src = c.m ? monsterImage(getMonster(c.m)) : null;
      out.push(
        <div key={`${x},${y}`} className={`mini__cell ${c.mark ? `is-${c.mark}` : ''}`}>
          {c.grass && <Grass />}
          {c.flag && <Flag owner={c.flag} />}
          {src && <img className={`mini__mon mini__mon--${(c.owner ?? 'P1').toLowerCase()}`} src={src} alt="" draggable={false} />}
          {c.label && <span className="mini__label">{c.label}</span>}
        </div>,
      );
    }
  return (
    <figure className="mini">
      <div className="mini__grid" style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }}>
        {out}
      </div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

const Mon = ({ id }: { id: string }) => {
  const d = getMonster(id);
  return <img className="howto__mon" src={monsterImage(d) ?? ''} alt={d.name} draggable={false} />;
};

const PAGES: { kicker: string; title: string; body: ReactNode; art: ReactNode }[] = [
  {
    kicker: 'MEMORIA',
    title: '魔獣の旗取り合戦',
    body: (
      <>
        <p>魔獣の<strong>動き方を覚えて捕まえ</strong>、仲間にした5体で<strong>相手の旗を奪う</strong>2人対戦ゲーム。</p>
        <p>流れは「記憶と捕獲 → 布陣 → バトル」の3つ。</p>
      </>
    ),
    art: (
      <div className="howto__trio">
        <Mon id="R1_01" />
        <Mon id="R3_02" />
        <Mon id="R5_01" />
      </div>
    ),
  },
  {
    kicker: 'STEP I',
    title: '動き方を覚える',
    body: (
      <>
        <p>盤の中央に魔獣が4体、<strong>5秒だけ</strong>姿を見せる。</p>
        <p>魔獣ごとに<strong>決まった動き方</strong>がある。例：ホークルは「前1→右1」。どの魔獣がどこにいて、どう動くかを覚える。</p>
      </>
    ),
    art: (
      <Mini
        cells={{
          '1,1': { m: 'R2_02' },
          '2,1': { m: 'R2_09' },
          '1,2': { m: 'R2_06' },
          '2,2': { m: 'R2_07' },
          '1,0': { mark: 'path' },
          '2,0': { mark: 'land', label: '着地' },
        }}
        caption="ホークル：前1→右1"
      />
    ),
  },
  {
    kicker: 'STEP I',
    title: '草むらを当てて捕獲',
    body: (
      <>
        <p>魔獣は草むらに隠れ、覚えた動き方どおりに移動する。</p>
        <p>欲しい魔獣が<strong>着地したマスをタップ</strong>すれば捕獲。交互に当て合い、ランクⅠ〜Ⅴの5体をそろえる。</p>
      </>
    ),
    art: (
      <Mini
        cells={Object.fromEntries(
          Array.from({ length: 25 }, (_, i) => [`${i % 5},${Math.floor(i / 5)}`, { grass: true, ...(i === 7 ? { mark: 'land' as const, label: 'ここ!' } : {}) }]),
        )}
        caption="着地したマスを当てる"
      />
    ),
  },
  {
    kicker: 'STEP II',
    title: '布陣する',
    body: (
      <>
        <p>自分の陣地（手前の2列）に、<strong>旗1本と魔獣5体</strong>を並べる。</p>
        <p>旗を守りつつ、攻めにも出られる配置を考える。</p>
      </>
    ),
    art: (
      <Mini
        cells={{
          '2,0': { flag: 'P2' },
          '1,0': { m: 'R1_03', owner: 'P2' },
          '3,0': { m: 'R2_04', owner: 'P2' },
          '2,4': { flag: 'P1' },
          '1,4': { m: 'R1_01' },
          '3,4': { m: 'R2_01' },
          '0,3': { m: 'R3_01' },
          '2,3': { m: 'R4_01' },
          '4,3': { m: 'R5_01' },
        }}
        caption="手前の2列が自分の陣地"
      />
    ),
  },
  {
    kicker: 'STEP III',
    title: 'ちょうどのマス数だけ動く',
    body: (
      <>
        <p>1手番に1体を選び、その魔獣の動き方どおり<strong>ちょうどランクの数だけ</strong>進む。</p>
        <p>盤の端は<strong>反対側につながっている</strong>。右へはみ出すと左から出てくる。</p>
      </>
    ),
    art: (
      <Mini
        cells={{
          '3,2': { m: 'R2_04' },
          '4,2': { mark: 'path' },
          '0,2': { mark: 'land', label: '着地' },
        }}
        caption="ヒノトカゲ：右2（端は反対側へ）"
      />
    ),
  },
  {
    kicker: 'STEP III',
    title: '入れ替わる・背負う',
    body: (
      <>
        <p>敵のマスに着地すると<strong>位置が入れ替わる</strong>。押し戻された敵は1手休み。敵は倒せない。</p>
        <p>通り道や着地点の<strong>味方は背負って</strong>一緒に運べる（1体まで）。敵と旗は通り抜けられない。</p>
      </>
    ),
    art: (
      <Mini
        cells={{
          '2,4': { m: 'R3_01' },
          '2,3': { m: 'R1_01', mark: 'pick', label: '背負う' },
          '2,2': { mark: 'path' },
          '2,1': { m: 'R1_04', owner: 'P2', mark: 'swap', label: '入れ替わり' },
        }}
        caption="ロックォン：前3"
      />
    ),
  },
  {
    kicker: 'VICTORY',
    title: '相手の旗を奪えば勝ち',
    body: (
      <>
        <p>動き方の最後のマスが<strong>相手の旗</strong>なら、その瞬間に勝利。</p>
        <p>長引くと<strong>旗の守りが崩れる</strong>。30手目からは旗の上下左右に着地しても勝ち、60手目・90手目でさらに範囲が広がる。</p>
      </>
    ),
    art: (
      <Mini
        cells={{
          '2,0': { flag: 'P2', mark: 'land', label: '奪取!' },
          '1,0': { mark: 'swap', label: '30手〜' },
          '3,0': { mark: 'swap', label: '30手〜' },
          '2,1': { mark: 'path' },
          '2,2': { mark: 'path' },
          '2,3': { m: 'R3_01' },
        }}
        caption="旗のマスに着地（長引くと周りでもOK）"
      />
    ),
  },
];

/** auto：観戦動画用。ページを自動でめくり、最後に onDone */
export function HowToPlay({ auto = false, onDone }: { auto?: boolean; onDone: () => void }) {
  const [page, setPage] = useState(0);
  const last = page === PAGES.length - 1;
  const next = () => (last ? onDone() : setPage((p) => p + 1));

  useEffect(() => {
    if (!auto) return;
    const t = window.setTimeout(next, page === 0 ? 4500 : 6500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, page]);

  useEffect(() => {
    if (auto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Enter' || e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') setPage((p) => Math.max(0, p - 1));
      else if (e.key === 'Escape') onDone();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, page]);

  const p = PAGES[page];
  return (
    <main className="howto">
      <div className="title__art" aria-hidden="true" />
      <div className="howto__panel" key={page}>
        <div className="howto__head">
          <Brand />
          <span className="howto__count">
            {page + 1} / {PAGES.length}
          </span>
        </div>
        <div className="howto__content">
          <div className="howto__text">
            <span className="howto__kicker">{p.kicker}</span>
            <h2 className="howto__title">{p.title}</h2>
            <div className="howto__body">{p.body}</div>
          </div>
          <div className="howto__art">{p.art}</div>
        </div>
        <div className="howto__dots">
          {PAGES.map((_, i) => (
            <span key={i} className={i === page ? 'is-on' : ''} />
          ))}
        </div>
        {!auto && (
          <div className="howto__nav">
            <button className="btn" onClick={onDone}>
              閉じる
            </button>
            <button className="btn" disabled={page === 0} onClick={() => setPage(page - 1)}>
              ← 戻る
            </button>
            <button className="btn btn--primary" onClick={next}>
              {last ? 'はじめる' : '次へ →'} <KeyHint k="Enter" />
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
