import { resolveAsset } from './assetRegistry';
import { KeyHint } from './common';

export function Brand() {
  return <img className="brand" src={resolveAsset('assets/icons/memoria.svg')!} alt="MEMORIA" />;
}

export function TitleScreen({ reveal, answer, start }: { reveal: number; answer: number; start: () => void }) {
  const steps = [
    { no: 'I', title: '覚える', text: `4体の魔獣の足取りを${reveal}秒で記憶し、${answer}秒以内に答えて仲間にする。`, image: 'monsters/R1_02' },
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
        <p className="title__lead">
          古代遺跡を舞台に、魔獣の足取りを記憶して
          <br />
          相手の旗を目指す、ふたりの対戦ボードゲーム。
        </p>
        <button className="btn btn--primary btn--title" onClick={start}>
          対戦をはじめる <KeyHint k="Enter" />
        </button>
        <span className="title__press">PRESS ENTER</span>
        <small className="title__note">2人対戦 ／ 同じPCで交互にプレイ</small>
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
