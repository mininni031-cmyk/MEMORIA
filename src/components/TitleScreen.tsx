import { resolveAsset } from './assetRegistry';

export function Brand() {
  return <img className="brand" src={resolveAsset('assets/icons/memoria.svg')!} alt="MEMORIA" />;
}

export function TitleScreen({ reveal, answer, start, online }: { reveal: number; answer: number; start: () => void; online: () => void }) {
  const rules = [
    { title: '魔獣の経路を覚える', text: `4体の経路を${reveal}秒間記憶。${answer}秒以内に答えて、ランクごとに1体を仲間にします。`, image: 'monsters/R1_02' },
    { title: '自陣に駒を並べる', text: '相手に見えないように、自陣の2列へ旗1本と仲間の魔獣5体を配置します。', image: 'flags/blue_flag' },
    { title: '相手の旗を奪う', text: '盤の端は反対側につながります。敵の駒と位置を交換しながら、旗を目指しましょう。', image: 'monsters/R5_03' },
  ];
  return <main className="phase phase--title">
    <section className="title-hero">
      <div className="title-copy">
        <h1><Brand /></h1>
        <h2>記憶で戦う、<br />魔獣の旗取り合戦。</h2>
        <p>古代遺跡を舞台に、魔獣の足取りを記憶して<br />相手の旗を目指す、ふたりの対戦ボードゲーム。</p>
        <div className="play-modes"><button className="btn btn--primary btn--large" onClick={online}>オンライン対戦</button><button className="btn" onClick={start}>同じPCで対戦 <kbd>Enter</kbd></button></div>
        <small>2人対戦　／　招待リンクで友達とプレイ</small>
      </div>
    </section>
    <h2 className="section-title">遊び方</h2>
    <div className="rule-grid">{rules.map((rule) =>
      <article key={rule.title}><img alt="" src={resolveAsset('assets/' + rule.image + '.png')!} /><div><h3>{rule.title}</h3><p>{rule.text}</p></div></article>
    )}</div>
  </main>;
}
