// ============================================================
// MEMORIA 型定義（UI・エンジン共通）
// ============================================================

export type PlayerId = 'P1' | 'P2';
/** U=前 D=後 L=左 R=右（P1視点＝正規表現） */
export type Dir = 'U' | 'D' | 'L' | 'R';
export type Rank = 1 | 2 | 3 | 4 | 5;

export interface Coord {
  x: number; // 0..size-1 左→右
  y: number; // 0..size-1 上→下
}

export interface MonsterDef {
  id: string; // 例: R1_01（画像ファイル名と対応）
  rank: Rank;
  name: string;
  /** P1視点の移動経路。例 "UURRR" */
  path: string;
  /** 画像パス（assets/ 以下の相対）。素材が無ければUIが仮図形を表示 */
  image: string;
  /** モチーフ（例：イノシシ） */
  motif: string;
  /** 見た目のメモ（画像を作るときの指示） */
  look: string;
  /** この動きになる理由（キャラ付け） */
  note: string;
  /** 捕獲に出てくるか。画像ができたら true にする（オンラインでも両者同じ値になるよう、画像の有無ではなくデータで持つ） */
  playable: boolean;
}

export interface GameConfig {
  boardSize: number;
  revealSeconds: number;
  answerSeconds: number;
  candidatesPerRank: number;
  maxCaptureFailures: number;
  /** 記憶フェーズで候補を置くマス（中央付近の2×2） */
  captureSlots: Coord[];
  /** 初期配置可能な行 */
  placementRows: Record<PlayerId, number[]>;
  /** 位置交換された敵が行動できない「自軍ターン数」。0で無効 */
  swapStunTurns: number;
  /** 味方に着地するとその味方を背負える（背負ったまま移動、背負われた側は降りて移動） */
  allowCarry: boolean;
  /** 移動経路の途中にいる味方1体を拾って背負える（背負えるのは合計1体まで） */
  pickupOnPath: boolean;
  /** 両者が最初の手番を終えるまで敵の旗への着地を禁止 */
  firstTurnFlagProtection: boolean;
  /** バトルの最大手数（パス含む）。到達で引き分け */
  maxBattleTurns: number;
  /** この手数から旗の守りが崩れ、旗の周り（はじめは上下左右1マス）に着地しても勝ち。null で無効 */
  flagAuraTurn: number | null;
  /** 崩れる範囲が1マス広がる間隔（手数） */
  flagAuraStep: number;
  /** 動き方を左右反転して使ってもよい（例：前1→右1 を 前1→左1 として） */
  allowMirror: boolean;
  /** 同一局面＋手番の出現回数がこの値に達したら引き分け */
  repetitionLimit: number;
  ranks: Rank[];
  captureFirstPlayer: PlayerId;
  battleFirstPlayer: PlayerId;
}

// ---------------- 捕獲フェーズ ----------------

export type CaptureResultKind = 'correct' | 'wrong' | 'timeout';

export interface CaptureResult {
  kind: CaptureResultKind;
  player: PlayerId;
  /** 捕まえた魔獣（correct のみ。外れ・時間切れは null） */
  defId: string | null;
  /** タップした草むら（時間切れは undefined） */
  answer?: Coord;
  /** 失敗上限到達による自動付与（発生時のみ） */
  grants?: { player: PlayerId; defId: string }[];
}

export interface CaptureState {
  rank: Rank;
  /** 盤上スロット順の候補 defId（captureSlots と同じ並び） */
  candidates: string[];
  /** まだ誰にも取られていない候補 */
  remaining: string[];
  stage: 'reveal' | 'answer' | 'feedback' | 'done';
  currentPlayer: PlayerId;
  starter: PlayerId;
  capturedBy: Record<PlayerId, string | null>;
  /** このランクでの外れ（空振り・時間切れ）の合計。上限に達すると自動付与 */
  missCount: number;
  /** 空っぽだと分かった草むら */
  misses: Coord[];
  lastResult: CaptureResult | null;
}

// ---------------- 配置フェーズ ----------------

export interface PlacementDraft {
  flag: Coord | null;
  monsters: Record<string, Coord | null>; // defId -> 位置
}

export interface PlacementState {
  current: PlayerId;
  /** handoff = 端末受け渡し画面 / placing = 配置中 / reveal = 一斉公開 */
  stage: 'handoff' | 'placing' | 'reveal';
  drafts: Record<PlayerId, PlacementDraft>;
  confirmed: Record<PlayerId, boolean>;
}

// ---------------- バトル ----------------

export interface MonsterPiece {
  uid: string; // `${owner}:${defId}`
  defId: string;
  owner: PlayerId;
  pos: Coord;
  /** 残り行動不能ターン（自軍ターン単位） */
  stunTurns: number;
  /** 背負っている味方の uid（背負いルール） */
  carrying?: string | null;
  /** 自分を背負っている味方の uid（背負われている間は同じマスにいる） */
  ridingOn?: string | null;
}

export type MoveOutcome = 'move' | 'swap' | 'win' | 'carry';

export interface LastMove {
  player: PlayerId;
  uid: string | null; // パスなら null
  from?: Coord;
  route?: Coord[];
  outcome?: MoveOutcome;
  swappedUid?: string;
  /** 一緒に動いた／交換された背負い相手 */
  riderUid?: string;
  /** 背負った味方（carry のとき） */
  carriedUid?: string;
  /** 背負われていた魔獣が降りた */
  dismount?: boolean;
  pass?: boolean;
}

export interface BattleState {
  pieces: MonsterPiece[];
  flags: Record<PlayerId, Coord>;
  current: PlayerId;
  /** バトル開始からの総手数（パス含む） */
  turnCount: number;
  turnsTaken: Record<PlayerId, number>;
  /** 局面キー -> 出現回数 */
  history: Record<string, number>;
  lastMove: LastMove | null;
}

export type ResultReason = 'flag' | 'repetition' | 'maxTurns' | 'noMoves';

export interface GameResult {
  winner: PlayerId | null; // null = 引き分け
  reason: ResultReason;
}

// ---------------- 全体 ----------------

export type Phase = 'title' | 'capture' | 'teamComplete' | 'placement' | 'battle' | 'result';

export interface GameState {
  phase: Phase;
  config: GameConfig;
  rngState: number;
  /** 各プレイヤーのチーム（ランク順の defId） */
  teams: Record<PlayerId, string[]>;
  capture: CaptureState | null;
  placement: PlacementState | null;
  battle: BattleState | null;
  result: GameResult | null;
  /** 何戦目か（再戦でインクリメント） */
  matchNumber: number;
}

export type Action =
  | { type: 'START_GAME' }
  | { type: 'END_REVEAL' }
  | { type: 'SUBMIT_ANSWER'; player: PlayerId; answer: Coord } // タップした草むら。そこに着地した魔獣を捕まえる
  | { type: 'CAPTURE_TIMEOUT'; player: PlayerId }
  | { type: 'ACK_CAPTURE_RESULT' }
  | { type: 'BEGIN_PLACEMENT' }
  | { type: 'START_PLACING'; player: PlayerId }
  | { type: 'PLACE_ITEM'; player: PlayerId; item: string; pos: Coord } // item = 'flag' | defId
  | { type: 'REMOVE_ITEM'; player: PlayerId; item: string }
  | { type: 'CONFIRM_PLACEMENT'; player: PlayerId }
  | { type: 'START_BATTLE' }
  | { type: 'MOVE'; player: PlayerId; uid: string; /** 左右反転した動き方で動く（allowMirror 時） */ mirror?: boolean }
  | { type: 'PASS'; player: PlayerId }
  | { type: 'REMATCH'; seed: number };
