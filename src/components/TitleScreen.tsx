import { useEffect, useState } from 'react';
import type { CpuLevel } from '../ai/cpu';
import { resolveAsset } from './assetRegistry';
import { KeyHint } from './common';

export function Brand() {
  return <img className="brand" src={resolveAsset('assets/icons/memoria.svg')!} alt="MEMORIA" />;
}

export type MenuChoice = { kind: 'cpu'; level: CpuLevel } | { kind: 'online' } | { kind: 'local' } | { kind: 'watch' } | { kind: 'howto' };

export function TitleScreen({ reveal, answer, onChoose }: { reveal: number; answer: number; onChoose: (c: MenuChoice) => void }) {
  const [level, setLevel] = useState<CpuLevel>(() => (localStorage.getItem('memoria:cpu') as CpuLevel) || 'normal');
  useEffect(() => {
    try {
      localStorage.setItem('memoria:cpu', level);
    } catch {
      /* noop */
    }
  }, [level]);

  // Enter で CPU 対戦
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.repeat) {
        e.preventDefault();
        onChoose({ kind: 'cpu', level });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [level, onChoose]);

  const steps = [
    { no: 'I', title: '覚える', text: `4体の魔獣の足取りを${reveal}秒で記憶し、${answer}秒以内に草むらを当てて仲間にする。`, image: 'monsters/R1_02' },
    { no: 'II', title: '布陣する', text: '自陣の2列に、旗1本と仲間の魔獣5体を相手に見せずに並べる。', image: 'flags/blue_flag' },
    { no: 'III', title: '旗を奪う', text: '盤の端は反対側へつながる。敵と位置を入れ替えながら旗を目指す。', image: 'monsters/R5_03' },
  ];
  return (
    <main className="title">
      <div className="title__art" aria-hidden="true" />
      <div className="title__copy">
        <h1 className="title__logo">
          <Brand />
        </h1>
        <p className="title__tagline">魔獣の旗取り合戦</p>

        <div className="menu">
          <div className="menu__row">
            <button className="btn btn--primary btn--title" onClick={() => onChoose({ kind: 'cpu', level })}>
              CPUと対戦 <KeyHint k="Enter" />
            </button>
            <div className="seg" role="radiogroup" aria-label="CPUの強さ">
              {(['normal', 'hard'] as CpuLevel[]).map((lv) => (
                <button key={lv} type="button" role="radio" aria-checked={level === lv} className={`seg__btn ${level === lv ? 'is-on' : ''}`} onClick={() => setLevel(lv)}>
                  {lv === 'normal' ? 'ふつう' : 'つよい'}
                </button>
              ))}
            </div>
          </div>
          <button className="btn btn--title btn--ghost" onClick={() => onChoose({ kind: 'online' })}>
            オンライン対戦
          </button>
          <button className="btn btn--title btn--ghost" onClick={() => onChoose({ kind: 'local' })}>
            ふたりで対戦（同じPC）
          </button>
          <div className="menu__subs">
            <button className="menu__sub" onClick={() => onChoose({ kind: 'howto' })}>
              遊び方
            </button>
            <button className="menu__sub" onClick={() => onChoose({ kind: 'watch' })}>
              CPU同士の対戦を観る
            </button>
          </div>
        </div>
      </div>
      <ol className="title__steps">
        {steps.map((s) => (
          <li key={s.no} className="step">
            <span className="step__no">{s.no}</span>
            <img alt="" src={resolveAsset('assets/' + s.image + '.png')!} />
            <div>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </main>
  );
}
