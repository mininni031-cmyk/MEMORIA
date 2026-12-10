import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PlayerId } from '../types/game';
import { getMonster } from '../data/monsters';
import { describePattern } from '../engine/patterns';
import { monsterImage } from './assetRegistry';
import { Monster } from './Monster';
import { useMatchInfo } from '../hooks/useMatch';

export const PLAYER_LABEL: Record<PlayerId, string> = { P1: 'P1', P2: 'P2' };
export const PLAYER_NAME: Record<PlayerId, string> = { P1: '青の陣', P2: '紅の陣' };
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
export const roman = (n: number) => ROMAN[n] ?? String(n);

/** 文中に置く陣営バッジ */
export function PlayerTag({ player }: { player: PlayerId }) {
  return (
    <span className={`ptag ptag--${player.toLowerCase()}`}>
      <Crest player={player} size={16} />
      {PLAYER_NAME[player]}
    </span>
  );
}

/** 陣営の紋章（盾形） */
export function Crest({ player, size = 40 }: { player: PlayerId; size?: number }) {
  return (
    <svg className={`crest crest--${player.toLowerCase()}`} width={size} height={size} viewBox="0 0 40 44" aria-hidden="true">
      <path d="M20 1 38 7v14c0 11-8 18-18 22C10 39 2 32 2 21V7Z" className="crest__shield" />
      <path d="M20 5 34 9.6V21c0 8.6-6 14.4-14 17.8C12 35.4 6 29.6 6 21V9.6Z" className="crest__inner" />
      <path d="m20 11 6 9-6 11-6-11Z" className="crest__gem" />
    </svg>
  );
}

/** 秒カウントダウン。running が true になった時点から計測し、0で onExpire を1回だけ呼ぶ */
export function useCountdown(seconds: number, running: boolean, onExpire: () => void, resetKey: unknown) {
  const [left, setLeft] = useState(seconds);
  const cb = useRef(onExpire);
  cb.current = onExpire;
  useEffect(() => {
    setLeft(seconds);
    if (!running) return;
    const deadline = Date.now() + seconds * 1000;
    let fired = false;
    const id = window.setInterval(() => {
      const ms = deadline - Date.now();
      setLeft(Math.max(0, ms / 1000));
      if (ms <= 0 && !fired) {
        fired = true;
        window.clearInterval(id);
        cb.current();
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [seconds, running, resetKey]);
  return left;
}

/** 砂時計ゲージ */
export function TimerBar({ left, total }: { left: number; total: number }) {
  const ratio = Math.max(0, Math.min(1, left / total));
  return (
    <div className={`timer ${ratio < 0.34 ? 'is-low' : ''}`} role="timer" aria-label={`残り${Math.ceil(left)}秒`}>
      <div className="timer__track">
        <div className="timer__fill" style={{ width: `${ratio * 100}%` }} />
      </div>
      <span className="timer__num">{Math.ceil(left)}</span>
    </div>
  );
}

/* ================= 画面レイアウト ================= */

/** 全フェーズ共通の舞台：上にHUD、中央に盤、左右に陣営 */
export function Stage({
  hud,
  left,
  right,
  children,
  phase,
  guide,
  guideSide = 'left',
  className = '',
}: {
  hud: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  phase: string;
  /** 左右どちらかの列の下に出す説明。縦画面ではその列の陣営一覧と入れ替わる（陣営は上下の帯にも出ているため） */
  guide?: ReactNode;
  guideSide?: 'left' | 'right';
  className?: string;
}) {
  // 縦レイアウトでは自分の陣営を下に置く（紅の陣から見るオンライン対戦では上下を入れ替える）
  const viewerP2 = useMatchInfo().viewer === 'P2';
  return (
    <div className={`stage stage--${phase} ${viewerP2 ? 'stage--viewer-p2' : ''} ${className}`}>
      {hud}
      <div className="stage__body">
        <aside className="stage__side stage__side--left">
          {left}
          {guideSide === 'left' && guide}
        </aside>
        <main className="stage__center">{children}</main>
        <aside className="stage__side stage__side--right">
          {right}
          {guideSide === 'right' && guide}
        </aside>
      </div>
    </div>
  );
}

/** 上部HUD：P1バナー / 中央プレート / P2バナー */
export function Hud({
  teams,
  active,
  title,
  sub,
  children,
}: {
  teams: Record<PlayerId, string[]>;
  active?: PlayerId | null;
  title: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="hud">
      <PlayerBanner player="P1" team={teams.P1} active={active === 'P1'} />
      <div className="hud__plate">
        <div className="hud__title">{title}</div>
        {sub && <div className="hud__sub">{sub}</div>}
        {children}
      </div>
      <PlayerBanner player="P2" team={teams.P2} active={active === 'P2'} />
    </header>
  );
}

function PlayerBanner({ player, team, active }: { player: PlayerId; team: string[]; active: boolean }) {
  const byRank = [1, 2, 3, 4, 5].map((r) => team.find((id) => getMonster(id).rank === r) ?? null);
  const who = useMatchInfo().labelOf(player);
  return (
    <div className={`banner banner--${player.toLowerCase()} ${active ? 'is-active' : ''}`}>
      <Crest player={player} size={44} />
      <div className="banner__text">
        <span className="banner__label">
          PLAYER {player === 'P1' ? 1 : 2}
          {who && <em className="banner__who">{who}</em>}
        </span>
        <strong className="banner__name">{PLAYER_NAME[player]}</strong>
      </div>
      <ol className="banner__slots" aria-label="捕獲済み">
        {byRank.map((id, i) => {
          const src = id ? monsterImage(getMonster(id)) : null;
          return (
            <li key={i} className={`slot ${id ? 'is-filled' : ''}`} title={id ? getMonster(id).name : `ランク${i + 1} 未捕獲`}>
              {src ? <img src={src} alt="" /> : <span>{roman(i + 1)}</span>}
            </li>
          );
        })}
      </ol>
      {active && <span className="banner__turn">TURN</span>}
    </div>
  );
}

/** 石板パネル */
export function Tablet({ title, children, className = '' }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`tablet ${className}`}>
      {title && <h3 className="tablet__title">{title}</h3>}
      <div className="tablet__body">{children}</div>
    </section>
  );
}

export interface RosterEntry {
  defId: string;
  stunned?: boolean;
  note?: string;
  /** info＝状態の説明（背負い等）、bad＝動けない等の注意 */
  noteTone?: 'info' | 'bad';
  selected?: boolean;
  onClick?: () => void;
  keyHint?: string;
  dim?: boolean;
}

/** 陣営の魔獣一覧（ランク順）。捕獲済みモンスターの画像と固有経路を常時確認できる */
export function Roster({
  player,
  entries,
  title,
  empty = '未捕獲',
  className = '',
}: {
  player: PlayerId;
  entries: RosterEntry[];
  title?: ReactNode;
  empty?: string;
  className?: string;
}) {
  const sorted = [...entries].sort((a, b) => getMonster(a.defId).rank - getMonster(b.defId).rank);
  return (
    <section className={`roster roster--${player.toLowerCase()} ${className}`}>
      <h3 className="roster__title">
        <Crest player={player} size={20} />
        {title ?? `${PLAYER_NAME[player]}の魔獣`}
        <span className="roster__count">{entries.length}/5</span>
      </h3>
      <ul className="roster__list">
        {[1, 2, 3, 4, 5].map((rank) => {
          const e = sorted.find((x) => getMonster(x.defId).rank === rank);
          if (!e) {
            return (
              <li key={`empty-${rank}`}>
                <div className="unit unit--empty">
                  <span className="unit__rank">{roman(rank)}</span>
                  <span className="unit__meta">
                    <small>RANK {roman(rank)}</small>
                    <strong>{empty}</strong>
                  </span>
                </div>
              </li>
            );
          }
          const def = getMonster(e.defId);
          const Tag = e.onClick ? 'button' : 'div';
          return (
            <li key={e.defId}>
              <Tag
                className={`unit ${e.selected ? 'is-selected' : ''} ${e.onClick ? 'is-clickable' : ''} ${e.dim ? 'is-dim' : ''}`}
                onClick={e.onClick}
                type={e.onClick ? 'button' : undefined}
              >
                <span className="unit__rank">{roman(def.rank)}</span>
                <Monster defId={e.defId} owner={player} variant="panel" showCard stunned={e.stunned} />
                <span className="unit__meta">
                  <strong>{def.name}</strong>
                  <small>{describePattern(def.path)}</small>
                  {e.note && <em className={`unit__note ${e.noteTone === 'info' ? 'is-info' : ''}`}>{e.note}</em>}
                </span>
                {e.keyHint && <span className="key">{e.keyHint}</span>}
              </Tag>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** 盤面上に重ねる告知バナー */
export function BoardBanner({
  children,
  tone = 'neutral',
  at = 'center',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'p1' | 'p2' | 'good' | 'bad';
  /** center＝盤を暗くして覆う / clear＝盤を暗くせず中央に表示（駒を見せたいとき） */
  at?: 'center' | 'clear';
}) {
  return (
    <div className={`board-banner board-banner--${tone} board-banner--${at}`}>
      <div className="board-banner__inner">{children}</div>
    </div>
  );
}

export function KeyHint({ k }: { k: string }) {
  return <span className="key">{k}</span>;
}

export function ErrorToast({ message, onClose }: { message: string | null; onClose: () => void }) {
  if (!message) return null;
  return (
    <div className="toast" role="alert" onClick={onClose}>
      {message}
    </div>
  );
}
