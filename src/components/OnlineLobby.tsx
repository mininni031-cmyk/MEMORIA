import { useEffect, useRef, useState } from 'react';
import { findMatch } from '../net/online';
import { isValidCode, makeRoomCode, normalizeCode } from '../net/protocol';
import type { OnlineInfo } from '../hooks/useMatch';
import { Brand } from './TitleScreen';

/** オンライン対戦の入口：ランダムマッチ／部屋を作る／合言葉で入る */
export function OnlineLobby({ onJoin, onBack }: { onJoin: (code: string) => void; onBack: () => void }) {
  const [searching, setSearching] = useState(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);

  useEffect(() => () => cancelRef.current?.(), []);

  const random = () => {
    setError(null);
    setSearching(true);
    cancelRef.current = findMatch(
      (code) => onJoin(code),
      () => {
        setSearching(false);
        setError('サーバーにつながりませんでした。少し待ってからもう一度お試しください。');
      },
    );
  };
  const cancel = () => {
    cancelRef.current?.();
    cancelRef.current = null;
    setSearching(false);
  };
  const code = normalizeCode(input);

  return (
    <main className="lobby">
      <div className="title__art" aria-hidden="true" />
      <div className="lobby__panel">
        <Brand />
        <h2 className="lobby__title">オンライン対戦</h2>
        {searching ? (
          <div className="lobby__wait">
            <div className="spinner" aria-hidden="true" />
            <p>対戦相手を探しています…</p>
            <button className="btn" onClick={cancel}>
              やめる
            </button>
          </div>
        ) : (
          <>
            <button className="btn btn--primary btn--title" onClick={random}>
              ランダムマッチ
            </button>
            <button className="btn btn--title btn--ghost" onClick={() => onJoin(makeRoomCode())}>
              部屋を作って友だちを招待
            </button>
            <form
              className="lobby__join"
              onSubmit={(e) => {
                e.preventDefault();
                if (isValidCode(code)) onJoin(code);
              }}
            >
              <input
                className="lobby__input"
                value={input}
                onChange={(e) => setInput(normalizeCode(e.target.value))}
                placeholder="合言葉（5文字）"
                aria-label="合言葉"
                autoComplete="off"
                spellCheck={false}
              />
              <button className="btn" type="submit" disabled={!isValidCode(code)}>
                入る
              </button>
            </form>
            {error && <p className="lobby__error">{error}</p>}
          </>
        )}
        <button className="lobby__back" onClick={onBack}>
          ← もどる
        </button>
      </div>
    </main>
  );
}

/** 部屋に入った後、相手がそろうまでの画面 */
export function RoomWaiting({ info, onLeave }: { info: OnlineInfo; onLeave: () => void }) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/?room=${info.code}`;
  return (
    <main className="lobby">
      <div className="title__art" aria-hidden="true" />
      <div className="lobby__panel">
        <Brand />
        {info.stage === 'full' ? (
          <>
            <h2 className="lobby__title">この部屋は満員です</h2>
            <p className="lobby__text">別の合言葉で入り直してください。</p>
          </>
        ) : info.stage === 'waiting' ? (
          <>
            <h2 className="lobby__title">相手を待っています</h2>
            <p className="lobby__text">この合言葉かリンクを相手に送ってください。</p>
            <div className="lobby__code" aria-label="合言葉">
              {info.code}
            </div>
            <button
              className="btn"
              onClick={() => {
                navigator.clipboard?.writeText(link).then(() => setCopied(true), () => setCopied(false));
              }}
            >
              {copied ? 'リンクをコピーしました' : '招待リンクをコピー'}
            </button>
            <div className="spinner" aria-hidden="true" />
          </>
        ) : (
          <>
            <h2 className="lobby__title">接続しています…</h2>
            <div className="spinner" aria-hidden="true" />
          </>
        )}
        <button className="lobby__back" onClick={onLeave}>
          ← メニューへ
        </button>
      </div>
    </main>
  );
}
