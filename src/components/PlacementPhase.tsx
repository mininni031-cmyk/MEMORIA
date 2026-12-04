import { useEffect, useState } from 'react';
import type { Action, GameState, PlayerId } from '../types/game';
import { getMonster } from '../data/monsters';
import { FLAG_ITEM, isDraftComplete, isInPlacementZone, itemAt, suggestPlacement } from '../engine/placement';
import { Board } from './Board';
import { Flag } from './Flag';
import { Monster } from './Monster';
import { PlayerTag, TeamPanel } from './common';

interface Props {
  online?:boolean;
  canAct?:boolean;
  state: GameState;
  dispatch: (a: Action) => boolean;
}

export function PlacementPhase({ state, dispatch, online=false, canAct=true }: Props) {
  const pl = state.placement!;
  const cfg = state.config;
  const player = pl.current;
  const [selected, setSelected] = useState<string>(FLAG_ITEM);

  useEffect(() => setSelected(FLAG_ITEM), [player, pl.stage]);

  // PC向けキーボード操作：0=旗 / 1〜5=ランクのモンスター / Enter=開始・確定・バトル開始
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (pl.stage === 'handoff') dispatch({ type: 'START_PLACING', player: pl.current });
        else if (pl.stage === 'reveal') dispatch({ type: 'START_BATTLE' });
        else if (isDraftComplete(pl.drafts[pl.current])) dispatch({ type: 'CONFIRM_PLACEMENT', player: pl.current });
      } else if (pl.stage === 'placing' && /^[0-9]$/.test(e.key)) {
        if (e.key === '0') setSelected(FLAG_ITEM);
        const id = state.teams[pl.current].find((m) => getMonster(m).rank === Number(e.key));
        if (id) setSelected(id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (pl.stage === 'handoff') {
    return (
      <div className="phase phase--handoff">
        <div className="handoff">
          <div className="handoff-flag"><Flag owner={player} /></div>
          <h2>{online?'あなたの初期配置':'端末の受け渡し'}</h2>
          <p>
            <PlayerTag player={player} /> {online?' の駒を配置します。':' に端末を渡してください。'}
            {!online && player === 'P2' && '（P1の配置は見えません）'}
          </p>
          <p className="muted">
            配置範囲：{player === 'P1' ? '下側' : '上側'}2列（18マス）。旗1本とモンスター5体を置きます。
          </p>
          <button className="btn btn--primary btn--large" onClick={() => dispatch({ type: 'START_PLACING', player })}>
            {player} として配置を開始 <kbd>Enter</kbd>
          </button>
        </div>
      </div>
    );
  }

  const reveal = pl.stage === 'reveal';
  const visible: PlayerId[] = reveal ? ['P1', 'P2'] : [player];
  const draft = pl.drafts[player];

  const renderCell = (x: number, y: number) => {
    for (const p of visible) {
      const it = itemAt(pl.drafts[p], { x, y });
      if (it === FLAG_ITEM) return <Flag owner={p} />;
      if (it) return <Monster defId={it} owner={p} showCard selected={!reveal && it === selected} />;
    }
    return null;
  };

  const onCell = (x: number, y: number) => {
    if (reveal) return;
    const pos = { x, y };
    const existing = itemAt(draft, pos);
    if (existing && existing !== selected) {
      setSelected(existing); // 置いた駒をタップ → 選択し直し
      return;
    }
    if (!isInPlacementZone(player, pos, cfg)) return;
    if (dispatch({ type: 'PLACE_ITEM', player, item: selected, pos })) {
      // 次の未配置アイテムを自動選択
      const items = [FLAG_ITEM, ...state.teams[player]];
      const placedNow = (it: string) => it === selected || (it === FLAG_ITEM ? !!draft.flag : !!draft.monsters[it]);
      const next = items.find((it) => !placedNow(it));
      if (next) setSelected(next);
    }
  };

  const autoPlace = () => {
    for (const it of [FLAG_ITEM, ...state.teams[player]]) dispatch({ type: 'REMOVE_ITEM', player, item: it });
    for (const { item, pos } of suggestPlacement(player, state.teams[player], cfg, Math.floor(Math.random() * 1e9))) {
      dispatch({ type: 'PLACE_ITEM', player, item, pos });
    }
  };

  const items = [FLAG_ITEM, ...state.teams[player]];
  const placedPos = (it: string) => (it === FLAG_ITEM ? draft.flag : draft.monsters[it]);

  return (
    <div className="phase phase--placement">
      <header className="phase__header">
        <h2>{reveal ? '配置を一斉公開' : '初期配置'}</h2>
        {!reveal && (
          <p className="phase__sub">
            <PlayerTag player={player} /> の配置中。アイテムを選んで黄色いマスをクリック。
          </p>
        )}
      </header>
      <div className="phase__body pc-3col">
        <aside className="side"><TeamPanel player={reveal ? 'P1' : player} team={state.teams[reveal ? 'P1' : player]} /></aside>
        <div className="phase__center">
          <Board
            size={cfg.boardSize}
            renderCell={renderCell}
            onCellClick={reveal ? undefined : onCell}
            cellClass={(x, y) => (!reveal && isInPlacementZone(player, { x, y }, cfg) ? 'is-zone' : '')}
          />
        </div>
        <aside className="side side--right">
          {reveal && <TeamPanel player="P2" team={state.teams.P2} />}
          <div className="panel">
            {reveal ? (
              <button className="btn btn--primary btn--large" disabled={!canAct} onClick={() => dispatch({ type: 'START_BATTLE' })}>
                {canAct?'バトル開始':'相手の開始を待っています'}
              </button>
            ) : (
              <>
                <div className="palette">
                  {items.map((it) => (
                    <button
                      key={it}
                      className={`palette__item ${selected === it ? 'is-selected' : ''} ${placedPos(it) ? 'is-placed' : ''}`}
                      onClick={() => setSelected(it)}
                    >
                      {it === FLAG_ITEM ? <Flag owner={player} /> : <Monster defId={it} owner={player} variant="panel" showCard />}
                      <span>{it === FLAG_ITEM ? '旗' : getMonster(it).name}</span>
                      <small>{placedPos(it) ? '配置済' : '未配置'}</small>
                    </button>
                  ))}
                </div>
                <div className="answer__actions">
                  <button className="btn" disabled={!placedPos(selected)} onClick={() => dispatch({ type: 'REMOVE_ITEM', player, item: selected })}>
                    選択中を外す
                  </button>
                  <button className="btn" onClick={autoPlace}>おまかせ配置</button>
                  <button
                    className="btn btn--primary"
                    disabled={!isDraftComplete(draft)}
                    onClick={() => dispatch({ type: 'CONFIRM_PLACEMENT', player })}
                  >
                    配置を確定 <kbd>Enter</kbd>
                  </button>
                </div>
                <p className="muted">キーボード：0＝旗 / 1〜5＝ランクのモンスターを選択 → 盤のマスをクリック</p>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
