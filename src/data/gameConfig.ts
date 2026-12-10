import type { GameConfig } from '../types/game';

/**
 * ゲームバランス調整用の設定値はすべてここに集約する。
 * 他のファイルに数値を直接書かないこと。
 */
export const GAME_CONFIG: GameConfig = {
  /** 盤面サイズ（N×N） */
  boardSize: 9,
  /** 記憶時間（秒） */
  revealSeconds: 5,
  /** 捕獲の回答制限時間（秒） */
  answerSeconds: 15,
  /** 各ランクで公開する候補数 */
  candidatesPerRank: 4,
  /** 同一対象への捕獲失敗の上限（到達で自動付与） */
  maxCaptureFailures: 3,
  /**
   * 記憶フェーズの配置マス。9×9 には厳密な中央2×2が無いため
   * 中央マス(4,4)を含む固定の2×2を使う（試作仕様）
   */
  captureSlots: [
    { x: 3, y: 3 },
    { x: 4, y: 3 },
    { x: 3, y: 4 },
    { x: 4, y: 4 },
  ],
  /** 初期配置範囲（P1=下側2列、P2=上側2列） */
  placementRows: { P1: [7, 8], P2: [0, 1] },
  /** 位置交換された敵モンスターの行動制限（自軍ターン数） */
  swapStunTurns: 1,
  /** 背負いルール：味方に着地すると背負い、背負ったまま移動できる。背負われた側は自分の経路で降りる */
  allowCarry: true,
  /** 通り道の味方1体を拾って背負える（背負えるのは合計1体まで） */
  pickupOnPath: true,
  /** 初手の旗取り制限 */
  firstTurnFlagProtection: true,
  /** 引き分けまでの最大手数 */
  maxBattleTurns: 100,
  /** 30手目から旗の周り1マス、60手目から2マス、90手目から3マスへの着地でも勝ち（100手まで長引かせない） */
  flagAuraTurn: 30,
  flagAuraStep: 30,
  allowMirror: false,
  /** 同一局面の繰り返しによる引き分け回数 */
  repetitionLimit: 3,
  /** 実施するランクの順番 */
  ranks: [1, 2, 3, 4, 5],
  /** ランク1の捕獲を先に行うプレイヤー（以降ランクごとに交代） */
  captureFirstPlayer: 'P1',
  /** バトルの先手（仕様未定義のため仮設定） */
  battleFirstPlayer: 'P1',
};

/** UI演出用の時間設定（ゲームルールではない） */
export const UI_TIMING = {
  /** バトル移動アニメーション 1マスあたり(ms) */
  moveStepMs: 180,
  /** 不正解時の正解経路アニメーション 1マスあたり(ms) */
  answerStepMs: 400,
  /** 記憶の後、魔獣が草むらに隠れて駆け回る演出の長さ(ms)。回答時間はこの後から数える */
  hideAnimMs: 1600,
  /** 捕獲の結果表示から自動で次へ進むまで(ms)。クリック・Enterで早送り */
  autoAdvanceMs: 1500,
  /** 自動付与が起きたとき（読む量が多い）の待ち時間(ms) */
  autoAdvanceGrantMs: 3000,
};

