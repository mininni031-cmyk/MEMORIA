import type { Action, Coord, GameState, PlayerId } from '../types/game';
import { applyAction } from '../engine/gameState';
import { evaluateMove, legalMoves } from '../engine/collision';
import { captureLanding } from '../engine/capture';
import { describePattern } from '../engine/patterns';
import { otherPlayer } from '../engine/errors';
import { sameCoord } from '../engine/movement';
import { getMonster } from '../data/monsters';

/**
 * CPUの手の「理由」を一言にする（観戦モードの解説字幕）。
 * CPUの判断（先読みの点数）は内部の数値なので、手を打った結果から決め手になった要素を選んで文章にする。
 * 乱数は使わない（録画の再現性のため）。
 */

export type Importance = 'normal' | 'key';
export interface Commentary {
  text: string;
  /** 勝負どころは字幕を長めに見せる */
  importance: Importance;
}

const nameOf = (state: GameState, uid: string) => {
  const p = state.battle!.pieces.find((q) => q.uid === uid)!;
  return getMonster(p.defId).name;
};
const pathOf = (state: GameState, uid: string) => {
  const p = state.battle!.pieces.find((q) => q.uid === uid)!;
  return describePattern(getMonster(p.defId).path);
};

function torusDist(a: Coord, b: Coord, n: number) {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.min(dx, n - dx) + Math.min(dy, n - dy);
}

/** side の魔獣のうち、今すぐ動ければ相手の旗を取れるもの */
function winningPieces(state: GameState, side: PlayerId): string[] {
  if (state.phase !== 'battle') return [];
  const b = state.battle!;
  return b.pieces.filter((p) => p.owner === side && !p.ridingOn).filter((p) => {
    const ev = evaluateMove(b, p.uid, state.config);
    return ev.legal && ev.outcome === 'win';
  }).map((p) => p.uid);
}

export function explainBattleAction(state: GameState, action: Action): Commentary {
  const b = state.battle!;
  const me = b.current;
  const opp = otherPlayer(me);
  if (action.type === 'PASS') return { text: '動ける魔獣がいないので、この手番はパス。', importance: 'normal' };
  if (action.type !== 'MOVE') return { text: '', importance: 'normal' };

  const uid = action.uid;
  const name = nameOf(state, uid);
  const path = pathOf(state, uid);
  const ev = evaluateMove(b, uid, state.config);
  const next = applyAction(state, action);

  if (next.phase === 'result' && next.result?.winner === me) {
    if (ev.auraWin) return { text: `守りが崩れた旗のすぐそばへ、${name}が着地。この一手で決着！`, importance: 'key' };
    return { text: `${name}の「${path}」がちょうど相手の旗に届く。この一手で決着！`, importance: 'key' };
  }

  const options = legalMoves(b, me, state.config).length;
  const threatsBefore = winningPieces(state, opp);
  const threatsAfter = winningPieces(next, opp);
  const myThreats = winningPieces(next, me);

  // 相手の勝ち筋を消す
  if (threatsBefore.length > 0 && threatsAfter.length === 0) {
    const danger = nameOf(state, threatsBefore[0]);
    const how =
      ev.outcome === 'swap' && ev.swapWith && threatsBefore.includes(ev.swapWith.uid)
        ? `${name}で${danger}と入れ替わり、旗から遠ざけて防ぐ`
        : `${name}を動かして${danger}の通り道をふさぐ`;
    return { text: `このままだと次に${danger}に旗を取られる。${how}。`, importance: 'key' };
  }
  if (threatsAfter.length > 0 && options > 1) {
    return { text: `相手の${nameOf(next, threatsAfter[0])}が旗を狙える形。防ぎきれず、${name}で別の勝ち筋を探す。`, importance: 'key' };
  }

  // 次の手で旗を取れる形を作る
  if (myThreats.length > 0) {
    const t = nameOf(next, myThreats[0]);
    const extra = myThreats.length > 1 ? `しかも狙いは${myThreats.length}つ。両方は止められない！` : '相手は止めに来るはず。';
    return { text: `${name}を動かして、次に${t}が旗を取れる形を作る。${extra}`, importance: 'key' };
  }

  // 他の手を選ぶと、次に旗を取られる（この手は安全）
  const unsafe = legalMoves(b, me, state.config).filter((u) => {
    if (u === uid) return false;
    const n2 = applyAction(state, { type: 'MOVE', player: me, uid: u });
    return n2.phase === 'battle' && winningPieces(n2, opp).length > 0;
  });
  if (options === 1) return { text: `動ける魔獣は${name}だけ。「${path}」で進むしかない。`, importance: 'normal' };
  if (unsafe.length > 0) {
    const bad = nameOf(state, unsafe[0]);
    const n2 = applyAction(state, { type: 'MOVE', player: me, uid: unsafe[0] });
    const killer = nameOf(n2, winningPieces(n2, opp)[0]);
    return {
      text: `${bad}を動かすと、道が開いて${killer}に旗を取られる。${name}なら安全。`,
      importance: unsafe.length >= options - 1 ? 'key' : 'normal',
    };
  }

  if (ev.outcome === 'swap' && ev.swapWith) {
    const enemy = getMonster(ev.swapWith.defId).name;
    return { text: `${name}が${enemy}のマスに着地して入れ替わる。${enemy}は元の位置へ押し戻され、1手休み。`, importance: 'normal' };
  }
  if (ev.pickup) {
    return { text: `${name}が通り道の${getMonster(ev.pickup.defId).name}を背負って一緒に移動。2体まとめて運ぶ。`, importance: 'normal' };
  }
  if (ev.outcome === 'carry' && ev.carryTarget) {
    return { text: `${name}が味方の${getMonster(ev.carryTarget.defId).name}を背負う。次は2体で動ける。`, importance: 'normal' };
  }
  if (ev.dismount) {
    return { text: `背負われていた${name}が降りて、自分の足で動き出す。`, importance: 'normal' };
  }

  // 相手の動きを止める
  const oppBefore = legalMoves({ ...b, current: opp }, opp, state.config);
  const oppAfter = next.phase === 'battle' ? legalMoves(next.battle!, opp, state.config) : [];
  const stopped = oppBefore.filter((u) => !oppAfter.includes(u));
  if (stopped.length > 0 && oppAfter.length < oppBefore.length) {
    return {
      text: `${name}を置いて${nameOf(state, stopped[0])}の通り道をふさぐ。相手の動ける魔獣が${oppBefore.length}体から${oppAfter.length}体に。`,
      importance: oppAfter.length <= 1 ? 'key' : 'normal',
    };
  }

  // 動いた魔獣が、相手の旗／自分の旗にどう近づいたか
  const n = state.config.boardSize;
  const piece = b.pieces.find((q) => q.uid === uid)!;
  const moved = next.battle!.pieces.find((q) => q.uid === uid)!;
  const toFlag = (c: Coord) => torusDist(c, b.flags[opp], n);
  const toHome = (c: Coord) => torusDist(c, b.flags[me], n);
  if (toFlag(moved.pos) < toFlag(piece.pos)) {
    const d = toFlag(moved.pos);
    return { text: d <= 2 ? `${name}の「${path}」で旗に迫る。相手の旗まであと${d}マス、プレッシャーをかける。` : `${name}の「${path}」で攻め上がる。相手の旗まであと${d}マス。`, importance: 'normal' };
  }
  if (toHome(moved.pos) < toHome(piece.pos)) {
    return { text: `${name}を自分の旗のそばへ戻して守りを固める。`, importance: 'normal' };
  }
  const waits = [
    `${name}で手を待つ。下手に動くと相手に隙を見せるため、影響の少ない手を選ぶ。`,
    `大きく動かず、${name}で様子を見る。相手が先に崩れるのを待つ。`,
    `${name}を少しだけ動かして形を保つ。ほかの魔獣は次の機会まで温存。`,
  ];
  return { text: waits[b.turnCount % waits.length], importance: 'normal' };
}

/** 捕獲：CPUが覚えていたか、勘でタップしたか */
export function explainCapture(state: GameState, player: PlayerId, cell: Coord): Commentary {
  const cap = state.capture!;
  const hit = cap.remaining.find((id) => sameCoord(captureLanding(state, id), cell));
  if (hit) {
    const m = getMonster(hit);
    return { text: `${m.name}は「${describePattern(m.path)}」で進んだはず…その着地点を狙う。`, importance: 'normal' };
  }
  void player;
  return { text: 'どこへ行ったか覚えきれていない。勘で草むらをタップ。', importance: 'normal' };
}

export const PLACEMENT_COMMENTARY: Commentary = {
  text: '旗の両隣に護衛を置き、残りの魔獣は前の列へ。守りながら攻めに出る布陣。',
  importance: 'normal',
};
