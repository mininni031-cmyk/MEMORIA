# MEMORIA UI・素材 引き継ぎ資料（ChatGPT向け）

> **2026-12-05 UI刷新**：画面は「古代遺跡の卓上ゲーム」テーマに作り直しました（キャラ素材はそのまま）。
> 共通レイアウトは `Stage`（上：`Hud`、左右：`Roster`／`Tablet`、中央：`Board`）。記憶フェーズの「中央4マスの拡大」は廃止し、盤面を画面の高さいっぱいまで拡大しています。
> 主なクラス：`.stage` `.hud` `.hud__plate` `.banner--p1|p2`（陣営バナー・捕獲スロット）`.board-frame`（盤の額縁）`.board-banner`（盤上の告知、`--clear`は盤を暗くしない）`.board-flash`（捕獲成功／不正解の演出）`.tablet`（羊皮紙の操作パネル）`.roster` `.unit`（陣営の魔獣一覧）`.curtain--p1|p2`（端末受け渡しの幕）`.title`（タイトル画面）。
> フォントは Google Fonts の Cinzel（英字）・Shippori Mincho B1（見出し）・Zen Kaku Gothic New（本文）。色・寸法は `src/styles/tokens.css`。
> 以下の §4 の旧クラス名（`.team-panel` `.panel` `.slot-zoom` など）は廃止済みです。


この資料は、UIデザインとキャラクター・盤面素材を制作する担当者向けです。
ゲームロジック（`src/engine/`）は触らずに、見た目だけを差し替えられる構造になっています。

対象環境：**PCブラウザ（横幅1024px以上）**、マウス＋キーボード操作。

---

## 1. 画面一覧と流れ

| # | 画面（`data-phase`） | 内容 | 主なコンポーネント |
|---|---|---|---|
| 1 | タイトル（title） | ロゴ・ルール概要・開始 | App.tsx |
| 2 | 記憶・捕獲（capture）×5ランク | 準備 → 5秒公開 → 伏せ → 1体ずつ回答 → 結果 | CapturePhase.tsx |
| 3 | 編成完了（teamComplete） | 両チーム5体の一覧 | App.tsx / TeamPanel |
| 4 | 受け渡し（placement・handoff） | 「P2に端末を渡してください」 | PlacementPhase.tsx |
| 5 | 初期配置（placement・placing） | 自陣2列に旗1本＋5体 | PlacementPhase.tsx |
| 6 | 配置公開（placement・reveal） | 両者の配置を一斉公開 | PlacementPhase.tsx |
| 7 | バトル（battle） | 交互に1体ずつ移動 | BattlePhase.tsx |
| 8 | 結果（result） | 勝者・敗者・引き分け、再戦 | ResultScreen.tsx |

### PCレイアウト（共通の3カラム）

```text
┌──────────── ヘッダー（フェーズ名・手番・手数） ────────────┐
│ 左サイド 300px │      盤面（9×9・正方形）      │ 右サイド 340px │
│ P1チーム／駒一覧 │  高さ = 画面高さ − 約120px    │ 拡大表示・操作  │
│                │  （最小440px／最大860px）      │ パネル・P2チーム │
└──────────────────────────────────────────────────┘
```

幅は `tokens.css` の `--side-left-w` `--side-right-w` `--board-size` で調整できます。

## 2. 差し替えのルール

1. **画像はファイルを置くだけ**：`src/assets/` 以下に決められたファイル名で置くと自動で使われます。無い場合は仮図形が表示されます。
2. **色・余白・フォント・角丸は `src/styles/tokens.css` のCSS変数**を変更してください。
3. **見た目のCSSは `src/styles/components.css` と `layout.css`**。クラス名は下記 §4。
4. コンポーネントのJSXを変更する場合も、`dispatch(...)` の呼び出しと `state` の読み取り部分は残してください（ルール判定はエンジン側にあり、UIにはありません）。
5. 外部サイトのキャラクター素材は使わないでください（オリジナル素材のみ）。

## 3. 必要な画像素材一覧

| ファイル名 | 用途 | 推奨サイズ | 備考 |
|---|---|---|---|
| `assets/monsters/R1_01.png` 〜 `R5_04.png`（20枚） | モンスター本体 | 512×512 px（正方形・透過PNG） | 縦横比は維持して表示（`object-fit: contain`）。盤上では1マスの約半分、拡大表示では約1/3の大きさ |
| `assets/flags/blue_flag.png` | P1の旗 | 256×256 px（透過PNG） | |
| `assets/flags/red_flag.png` | P2の旗 | 256×256 px（透過PNG） | |
| `assets/backgrounds/stone_board.png` | 盤面背景 | 1800×1800 px（正方形） | 9×9のマス目は描かない（CSSで描画）。現状はマス自体に色があるので、使う場合は `--board-light/--board-dark` を半透明に |
| `assets/icons/`（任意） | ボタン用アイコン等 | 64×64 px（SVG推奨） | 現状未使用。追加時はコンポーネント側で参照を追加 |

`.webp` / `.jpg` / `.svg` も使えます（拡張子違いを自動解決）。

### キャラクター一覧（画像ファイル名＝ID）

| ID | ランク | 名前 | 移動（P1視点） | 移動の表記 |
|---|---:|---|---|---|
| R1_01 | 1 | トッシン | U | 前1 |
| R1_02 | 1 | ヤドロン | D | 後1 |
| R1_03 | 1 | レフガニ | L | 左1 |
| R1_04 | 1 | ライガニ | R | 右1 |
| R2_01 | 2 | カゼオオカミ | UU | 前2 |
| R2_02 | 2 | ホークル | UR | 前1→右1 |
| R2_03 | 2 | イワゴロウ | DL | 後1→左1 |
| R2_04 | 2 | ヒノトカゲ | RR | 右2 |
| R3_01 | 3 | ロックォン | UUU | 前3 |
| R3_02 | 3 | シェルドン | UUR | 前2→右1 |
| R3_03 | 3 | タウロス | LLL | 左3 |
| R3_04 | 3 | オービット | RDD | 右1→後2 |
| R4_01 | 4 | フレイグ | UUUU | 前4 |
| R4_02 | 4 | ルミエラ | UURR | 前2→右2 |
| R4_03 | 4 | グラドン | DDDD | 後4 |
| R4_04 | 4 | ヨウカ | UUUL | 前3→左1 |
| R5_01 | 5 | フレアドラゴン | UUUUU | 前5 |
| R5_02 | 5 | ブリザードドラゴン | UURRR | 前2→右3 |
| R5_03 | 5 | リーフドラゴン | LLLUU | 左3→前2 |
| R5_04 | 5 | ノヴァドラゴン | DDDDR | 後4→右1 |

### キャラクターの向き（重要）

- **画像は「前を向いた状態」＝画面上方向を向いた絵**で作ってください。
- P1の駒は前＝画面上、P2の駒は前＝画面下です。現在は画像を回転させていません。P2を180度回転させたい場合は CSS で `.monster--p2 .monster__img { transform: rotate(180deg); }` を追加するだけです（ロジックへの影響なし）。
- 移動カードは常に**画面上の実際の移動方向**で描かれます（P2のカードは自動で180度回転済み）。

## 4. コンポーネント仕様

### MovementCard（移動パターンカード／SVG）

| Prop | 型 | 説明 |
|---|---|---|
| `screenPath` | string | 画面上の絶対方向の経路（例 `"UURRR"`）。P2は `toScreenPath(path, 'P2')` で回転済み |
| `progress` | number? | 描画する歩数（アニメーション用）。省略で全体 |
| `size` | number \| string | 表示サイズ |

描画仕様：クリーム背景（`--card-bg`）、6×6方眼（`--card-grid`）、スタート＝紫の丸（`--card-start`）、経路＝オレンジの矢印（`--card-arrow`）、曲がり角は90度、矢印先端は最終マスの中心、経路全体が中央に収まるよう自動配置。**画像生成ではなく、このSVGをそのまま使ってください**（色はCSS変数で変更可）。

### Monster

| Prop | 型 | 説明 |
|---|---|---|
| `defId` | string | キャラクターID |
| `owner` | 'P1' \| 'P2' \| null | 所有者（nullは捕獲前） |
| `showCard` | boolean | 頭上に移動カード |
| `faceDown` | boolean | 伏せ札 |
| `stunned` | boolean | 位置交換による行動不可 |
| `selected` | boolean | 選択中 |
| `variant` | 'board' \| 'large' \| 'panel' | 盤上／記憶フェーズ拡大／一覧 |

CSSクラス：`.monster` `.monster--p1|p2|neutral` `.monster--board|large|panel` `.is-selected` `.is-stunned` `.is-facedown`
内部：`.monster__card`（頭上カード）`.monster__body` `.monster__img` `.monster__placeholder` `.monster__back`（伏せ札の裏面）`.monster__stun`
属性：`data-monster-id`、`data-facing="up|down"`

### Board

9×9のCSSグリッド。セルは `.board__cell`（`data-x` `data-y`）、状態クラス：

| クラス | 意味 |
|---|---|
| `.is-light` / `.is-dark` | 市松模様 |
| `.is-slot` | 記憶フェーズの中央2×2 |
| `.is-zone` | 配置可能マス |
| `.is-own` | 手番側の自駒があるマス（クリック可） |
| `.is-route` | プレビュー中の経路 |
| `.is-landing` / `.is-landing-bad` | 着地点（移動可／不可） |
| `.is-blocked` | 衝突したマス |
| `.is-last` | 直前の手の着地点 |
| `.board__badge` | 経路の歩数（1,2,3…） |

### Flag

`.flag.flag--p1|p2`、`data-flag`。画像が無ければSVGの仮旗（色は `--p1` / `--p2`）。

### TeamPanel / PieceList

捕獲済みモンスターの常時表示（画像・移動カード・名前・ランク・経路表記）。バトル中は手番側をクリックで選択でき、行動不可・移動不可の状態も表示。クラス：`.team-panel--p1|p2` `.is-active` `.team-panel__item.is-clickable|is-selected`。

### その他

`.btn` `.btn--primary` `.btn--large`、`.player-tag--p1|p2`、`.timer`（記憶5秒・回答15秒のバー）、`.dpad`（回答の方向ボタン）、`.slot-zoom`（中央2×2の拡大表示）、`.feedback--correct|wrong|timeout`、`.toast`（不正操作のメッセージ）、`kbd`（キーボードショートカット表示）。

## 5. デザイントークン（`src/styles/tokens.css`）

| 区分 | 変数 |
|---|---|
| プレイヤー色 | `--p1` `--p1-soft` `--p2` `--p2-soft` `--neutral` |
| 盤面 | `--board-light` `--board-dark` `--board-line` `--board-zone` `--board-slot` `--route` `--landing-ok` `--landing-bad` `--last-move` |
| カード | `--card-bg` `--card-grid` `--card-start` `--card-arrow` |
| UI | `--bg` `--surface` `--text` `--muted` `--accent` `--ok` `--ng` `--flag-pole` |
| フォント | `--font-body` `--font-display` `--fs-sm/md/lg/xl` |
| 余白 | `--sp-1/2/3/4/6` |
| 角丸 | `--radius-sm/md/lg` |
| レイアウト | `--side-left-w` `--side-right-w` `--board-size` |

## 6. 演出（アニメーション）を足す場合

- 移動アニメーションの速さ：`src/data/gameConfig.ts` の `UI_TIMING.moveStepMs`（1マスあたり）、不正解時の経路表示は `answerStepMs`。
- 移動中の駒は `.piece-wrap.is-moving`。CSSトランジションやエフェクトを追加しても、手番交代のタイミング（アニメーション終了後）は変わりません。
- 位置交換・勝利・捕獲成功などの演出は、`state.battle.lastMove.outcome`（`move|swap|win`）や `state.capture.lastResult.kind`（`correct|wrong|timeout`）を見て追加できます。

## 7. デザインで決めてほしいこと

1. 20体のキャラクターデザイン（前を向いた正面または後ろ姿、正方形・透過）
2. 石盤風などの盤面テーマと、それに合う `tokens.css` の配色
3. 旗2種（青・赤）
4. 伏せ札の裏面デザイン（現在は紫のストライプ＋「?」。CSSの `.monster__back` で変更可、画像化も可）
5. タイトルロゴ（現在はテキスト「MEMORIA」）
6. 記憶フェーズの「覚えて！」演出、勝利演出のトーン
