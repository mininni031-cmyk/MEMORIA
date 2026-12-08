import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Action, GameState, PlayerId } from '../types/game';
import { applyAction, createInitialState, replay } from '../engine/gameState';
import { mustPass } from '../engine/battle';
import { UI_TIMING } from '../data/gameConfig';
import { chooseBattleAction, chooseCaptureCell, choosePlacement, type CpuLevel } from '../ai/cpu';
import { RoomConnection, type ConnStatus } from '../net/online';
import { explainBattleAction, explainCapture, PLACEMENT_COMMENTARY, type Commentary } from '../ai/explain';
import type { ServerMsg } from '../net/protocol';
import { newSeed } from './useGame';

export type MatchMode =
  | { kind: 'local' }
  | { kind: 'cpu'; level: CpuLevel }
  | { kind: 'online'; code: string }
  /** CPU同士の観戦（動画用）。P1・P2 それぞれの強さ */
  | { kind: 'watch'; levels: Record<PlayerId, CpuLevel> };

export interface OnlineInfo {
  code: string;
  status: ConnStatus;
  /** waiting＝相手待ち / playing＝対局中 / full＝満員 */
  stage: 'connecting' | 'waiting' | 'playing' | 'full';
  peerOnline: boolean;
}

export interface MatchInfo {
  mode: MatchMode;
  /** この画面で操作できる陣営 */
  controls: PlayerId[];
  /** 盤をこの陣営の視点で表示（P2なら上下反転）。同じPCで遊ぶときは null */
  viewer: PlayerId | null;
  /** 相手（CPU・オンライン）の手。盤で動かしてから onIncomingDone で確定する */
  incoming: Action | null;
  onIncomingDone: () => void;
  /** 自分の操作が弾かれた回数（盤の仮表示を戻すため） */
  rejectTick: number;
  rematch: () => void;
  rematchReady: PlayerId[];
  leave: () => void;
  online: OnlineInfo | null;
  /** 陣営名に添える呼び名（あなた / CPU / 相手）。同じPCなら空 */
  labelOf: (p: PlayerId) => string;
  /** 観戦モードの解説字幕（CPUがなぜその手にしたか） */
  commentary: (Commentary & { player: PlayerId; key: number }) | null;
}

const LOCAL_INFO: MatchInfo = {
  mode: { kind: 'local' },
  controls: ['P1', 'P2'],
  viewer: null,
  incoming: null,
  onIncomingDone: () => {},
  rejectTick: 0,
  rematch: () => {},
  rematchReady: [],
  leave: () => {},
  online: null,
  labelOf: () => '',
  commentary: null,
};

export const MatchContext = createContext<MatchInfo>(LOCAL_INFO);
export const useMatchInfo = () => useContext(MatchContext);

/** CPU・オンラインで自動的に進める待ち時間(ms)（演出用） */
export const AUTO_STEP_MS = {
  beginPlacement: 2500,
  startBattle: 3000,
  autoPass: 1200,
  cpuThink: 700,
  cpuCaptureMin: 1100,
  cpuCaptureJitter: 900,
};

/** 観戦モードで字幕を読ませる間(ms) */
export const WATCH_MS = { capture: 1100, placement: 2200, move: 1300, keyMove: 2800 };

/**
 * 対局の進行役。同じPC・CPU・オンラインの違いをここに閉じ込め、
 * 画面側は dispatch と MatchInfo だけを見る。
 */
/** ready=false の間は対局を始めない（観戦動画の冒頭で遊び方を見せる間） */
export function useMatch(mode: MatchMode, onLeave: () => void, ready = true) {
  const stateRef = useRef<GameState>(createInitialState(newSeed()));
  const appliedRef = useRef(0); // 適用済みアクション数（オンラインの at に使う）
  const queueRef = useRef<Action[]>([]); // サーバーから届いて未適用の操作
  const [incoming, setIncoming] = useState<Action | null>(null);
  const incomingRef = useRef<Action | null>(null);
  const [, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [rejectTick, setRejectTick] = useState(0);
  const [me, setMe] = useState<PlayerId>('P1');
  const meRef = useRef<PlayerId>('P1');
  const [online, setOnline] = useState<OnlineInfo | null>(mode.kind === 'online' ? { code: mode.code, status: 'connecting', stage: 'connecting', peerOnline: false } : null);
  const [rematchReady, setRematchReady] = useState<PlayerId[]>([]);
  const [commentary, setCommentary] = useState<MatchInfo['commentary']>(null);
  const say = (player: PlayerId, c: Commentary) => setCommentary({ ...c, player, key: Date.now() });
  const connRef = useRef<RoomConnection | null>(null);
  const bump = () => setVersion((v) => v + 1);

  const applyNow = useCallback((a: Action): boolean => {
    try {
      stateRef.current = applyAction(stateRef.current, a);
      appliedRef.current++;
      setError(null);
      bump();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    }
  }, []);

  const setInc = (a: Action | null) => {
    incomingRef.current = a;
    setIncoming(a);
  };

  /** 届いた操作を順に適用。相手の移動は盤で動かすため一旦止める */
  const drain = useCallback(() => {
    while (queueRef.current.length && !incomingRef.current) {
      const a = queueRef.current[0];
      if (a.type === 'MOVE' && a.player !== meRef.current && stateRef.current.phase === 'battle') {
        setInc(a);
        return;
      }
      queueRef.current.shift();
      if (a.type === 'REMATCH') setRematchReady([]);
      applyNow(a);
    }
  }, [applyNow]);

  const onIncomingDone = useCallback(() => {
    const a = incomingRef.current;
    if (!a) return;
    if (mode.kind === 'online') queueRef.current.shift();
    setInc(null);
    applyNow(a);
    drain();
  }, [applyNow, drain, mode.kind]);

  // ---------- オンライン接続 ----------
  useEffect(() => {
    if (mode.kind !== 'online') return;
    const onMessage = (m: ServerMsg) => {
      switch (m.t) {
        case 'waiting':
          meRef.current = m.you;
          setMe(m.you);
          setOnline((o) => o && { ...o, stage: 'waiting' });
          break;
        case 'sync':
          meRef.current = m.you;
          setMe(m.you);
          queueRef.current = [];
          setInc(null);
          stateRef.current = replay(m.seed, m.actions);
          appliedRef.current = m.actions.length;
          setOnline((o) => o && { ...o, stage: 'playing', peerOnline: m.peerOnline });
          bump();
          break;
        case 'action':
          queueRef.current.push(...m.actions);
          drain();
          break;
        case 'reject':
          setError(m.reason);
          setRejectTick((t) => t + 1);
          break;
        case 'peer':
          setOnline((o) => o && { ...o, peerOnline: m.online });
          break;
        case 'rematch':
          setRematchReady(m.ready);
          break;
        case 'full':
          setOnline((o) => o && { ...o, stage: 'full' });
          break;
      }
    };
    const conn = new RoomConnection(mode.code, onMessage, (status) => setOnline((o) => o && { ...o, status }));
    connRef.current = conn;
    return () => conn.close();
  }, [mode, drain]);

  // ---------- 操作の入口 ----------
  const dispatch = useCallback(
    (a: Action): boolean => {
      if (mode.kind !== 'online') return applyNow(a);
      const conn = connRef.current;
      if (!conn) return false;
      // 楽観適用はしない：サーバーの確定を待って全員同じ順で適用する
      conn.sendActions(appliedRef.current + queueRef.current.length, [a]);
      return true;
    },
    [applyNow, mode.kind],
  );

  /** まとめて送る（オンラインの布陣確定など） */
  const dispatchMany = useCallback(
    (as: Action[]) => {
      if (mode.kind !== 'online') {
        as.forEach(applyNow);
        return;
      }
      connRef.current?.sendActions(appliedRef.current + queueRef.current.length, as);
    },
    [applyNow, mode.kind],
  );

  // ---------- 自動進行（CPU・オンライン） ----------
  const s = stateRef.current;
  const cap = s.capture;
  const pl = s.placement;
  const b = s.battle;
  const stepKey = [
    s.phase,
    s.matchNumber,
    cap?.rank,
    cap?.stage,
    cap?.currentPlayer,
    cap?.missCount,
    cap?.remaining.length,
    pl?.current,
    pl?.stage,
    b?.turnCount,
    online?.stage,
    me,
  ].join('|');

  useEffect(() => {
    if (mode.kind === 'local' || incoming) return;
    const st = stateRef.current;
    const timers: number[] = [];
    const later = (ms: number, f: () => void) => timers.push(window.setTimeout(f, ms));
    const isCpu = mode.kind === 'cpu' || mode.kind === 'watch';
    // CPUが受け持つ陣営と、その強さ
    const cpuSides: PlayerId[] = mode.kind === 'watch' ? ['P1', 'P2'] : mode.kind === 'cpu' ? ['P2'] : [];
    const levelOf = (p: PlayerId): CpuLevel => (mode.kind === 'watch' ? mode.levels[p] : mode.kind === 'cpu' ? mode.level : 'normal');
    const isCpuSide = (p: PlayerId) => cpuSides.includes(p);
    const mine = (p: PlayerId) => (mode.kind === 'watch' ? false : mode.kind === 'cpu' ? p === 'P1' : p === meRef.current);

    if (mode.kind === 'online' && online?.stage !== 'playing') return;

    if (st.phase === 'title') {
      if (ready) later(isCpu ? 0 : 300, () => dispatch({ type: 'START_GAME' }));
    } else if (st.phase === 'teamComplete') {
      later(AUTO_STEP_MS.beginPlacement, () => dispatch({ type: 'BEGIN_PLACEMENT' }));
    } else if (st.phase === 'capture' && isCpu) {
      const c = st.capture!;
      if (c.stage === 'answer' && isCpuSide(c.currentPlayer)) {
        const side = c.currentPlayer;
        const first = c.lastResult === null && c.missCount === 0 && !c.capturedBy.P1 && !c.capturedBy.P2;
        const wait = (first ? UI_TIMING.hideAnimMs : 0) + AUTO_STEP_MS.cpuCaptureMin + Math.random() * AUTO_STEP_MS.cpuCaptureJitter;
        later(wait, () => {
          const answer = chooseCaptureCell(stateRef.current, levelOf(side));
          if (mode.kind !== 'watch') return applyNow({ type: 'SUBMIT_ANSWER', player: side, answer });
          // 観戦：狙いを字幕で見せてからタップ
          say(side, explainCapture(stateRef.current, side, answer));
          later(WATCH_MS.capture, () => applyNow({ type: 'SUBMIT_ANSWER', player: side, answer }));
        });
      }
    } else if (st.phase === 'placement') {
      const p = st.placement!;
      if (p.stage === 'reveal') {
        later(AUTO_STEP_MS.startBattle, () => dispatch({ type: 'START_BATTLE' }));
      } else if (mode.kind === 'cpu' && p.current === 'P1' && p.stage === 'handoff') {
        applyNow({ type: 'START_PLACING', player: 'P1' }); // 自分の番は受け渡し画面を出さない
      } else if (isCpuSide(p.current)) {
        const cpuSide = p.current;
        if (mode.kind === 'watch' && p.stage === 'handoff') say(cpuSide, PLACEMENT_COMMENTARY);
        later(mode.kind === 'watch' ? WATCH_MS.placement : 400, () => {
          const cur = stateRef.current;
          const acts: Action[] = [];
          if (cur.placement!.stage === 'handoff') acts.push({ type: 'START_PLACING', player: cpuSide });
          for (const { item, pos } of choosePlacement(cur, cpuSide)) acts.push({ type: 'PLACE_ITEM', player: cpuSide, item, pos });
          acts.push({ type: 'CONFIRM_PLACEMENT', player: cpuSide });
          acts.forEach(applyNow);
        });
      }
    } else if (st.phase === 'battle') {
      const cur = st.battle!.current;
      if (isCpuSide(cur)) {
        later(AUTO_STEP_MS.cpuThink, () => {
          const a = chooseBattleAction(stateRef.current, levelOf(cur));
          const play = () => (a.type === 'MOVE' ? setInc(a) : applyNow(a));
          if (mode.kind !== 'watch') return play();
          // 観戦：理由を字幕で出し、読める間をおいてから指す（勝負どころは長め）
          const c = explainBattleAction(stateRef.current, a);
          say(cur, c);
          later(c.importance === 'key' ? WATCH_MS.keyMove : WATCH_MS.move, play);
        });
      } else if (mine(cur) && mustPass(st)) {
        later(AUTO_STEP_MS.autoPass, () => dispatch({ type: 'PASS', player: cur }));
      }
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey, incoming, mode, ready]);

  const rematch = useCallback(() => {
    if (mode.kind === 'online') connRef.current?.send({ t: 'rematch' });
    else applyNow({ type: 'REMATCH', seed: newSeed() });
  }, [applyNow, mode.kind]);

  const leave = useCallback(() => {
    connRef.current?.close();
    onLeave();
  }, [onLeave]);

  const controls: PlayerId[] = mode.kind === 'local' ? ['P1', 'P2'] : mode.kind === 'cpu' ? ['P1'] : mode.kind === 'watch' ? [] : [me];
  const info: MatchInfo = {
    mode,
    controls,
    viewer: mode.kind === 'local' ? null : mode.kind === 'cpu' || mode.kind === 'watch' ? 'P1' : me,
    incoming,
    onIncomingDone,
    rejectTick,
    rematch,
    rematchReady,
    leave,
    online,
    commentary: mode.kind === 'watch' ? commentary : null,
    labelOf: (p) =>
      mode.kind === 'local'
        ? ''
        : mode.kind === 'watch'
          ? `CPU・${mode.levels[p] === 'hard' ? 'つよい' : 'ふつう'}`
          : mode.kind === 'cpu'
            ? p === 'P1'
              ? 'あなた'
              : 'CPU'
            : p === me
              ? 'あなた'
              : '相手',
  };

  return { state: stateRef.current, dispatch, dispatchMany, error, clearError: () => setError(null), info };
}
