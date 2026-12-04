import { useCallback, useEffect, useRef, useState } from 'react';
import type { Action, GameState, PlayerId } from '../types/game';
import { applyAction } from '../engine/gameState';
import { CapturePhase } from './CapturePhase';
import { BattlePhase } from './BattlePhase';
import { PlacementPhase } from './PlacementPhase';
import { ResultScreen } from './ResultScreen';
import { Brand } from './TitleScreen';
import { TeamPanel } from './common';

type Snapshot = { state:GameState; revision:number; player:PlayerId; actor:PlayerId; room:string; deadline:number|null; active:boolean };
type Seat = { room:string; token:string };
const storageKey='memoria.online.seat';
const urlRoom = () => new URLSearchParams(location.search).get('room')?.toUpperCase() || '';
function recovery(): Seat|null {
  try {
    const saved=JSON.parse(sessionStorage.getItem(storageKey) || 'null');
    return saved && (!urlRoom() || saved.room===urlRoom()) ? saved : null;
  } catch { return null; }
}
function endpoint() {
  const origin = import.meta.env.VITE_MEMORIA_WS_URL;
  if (origin) return origin;
  return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/memoria/ws';
}

export function OnlineGame({exit}:{exit:()=>void}) {
  const [room,setRoom]=useState(urlRoom);
  const [view,setView]=useState<Snapshot|null>(null);
  const [joining,setJoining]=useState(false);
  const [error,setError]=useState('');
  const [copied,setCopied]=useState(false);
  const socket=useRef<WebSocket|null>(null);
  const live=useRef<Snapshot|null>(null);
  const [state,setState]=useState<GameState|null>(null);
  const draft=useRef<GameState|null>(null);
  const pending=useRef(false);
  const connect=useCallback((hello:object)=>{
    if(socket.current) return;
    setJoining(true);setError('');
    const ws=new WebSocket(endpoint());
    socket.current=ws;
    ws.onopen=()=>ws.send(JSON.stringify(hello));
    ws.onmessage=event=>{
      const message=JSON.parse(event.data);
      if(message.type==='seat'){
        sessionStorage.setItem(storageKey,JSON.stringify({room:message.room,token:message.token}));
        setRoom(message.room);
      } else if(message.type==='view'){
        live.current=message;draft.current=message.state;
        pending.current=false;setView(message);setState(message.state);setJoining(false);setError('');
      } else if(message.type==='error'){
        setError(message.message);pending.current=false;
        if(!live.current){ws.onclose=null;ws.close();socket.current=null;setJoining(false);sessionStorage.removeItem(storageKey);}
      }
    };
    ws.onclose=event=>{
      socket.current=null;live.current=null;draft.current=null;setView(null);setState(null);setJoining(false);pending.current=false;
      if(event.code===1000)sessionStorage.removeItem(storageKey);
      setError(event.code===1000?'対戦ルームが終了しました。':'接続が切れました。再接続してください。');
    };
  },[]);
  useEffect(()=>{
    const seat=recovery();if(seat)connect({type:'resume',...seat});
    return ()=>{const ws=socket.current;if(ws){ws.onclose=null;ws.close();socket.current=null;}};
  },[connect]);
  const dispatch=useCallback((action:Action):boolean=>{
    const v=live.current,s=draft.current,ws=socket.current;
    if(!v?.active || v.actor!==v.player || !s || ws?.readyState!==WebSocket.OPEN || pending.current)return false;
    if(action.type==='END_REVEAL'||action.type==='CAPTURE_TIMEOUT')return false;
    if(action.type==='PLACE_ITEM'||action.type==='REMOVE_ITEM'){
      try {const next=applyAction(s,action);draft.current=next;setState(next);return true;}
      catch(e){setError(String(e));return false;}
    }
    const placement=s.placement?.drafts[v.player];
    const positions=action.type==='CONFIRM_PLACEMENT' && placement ? {flag:placement.flag,...placement.monsters}:undefined;
    pending.current=true;
    ws.send(JSON.stringify({type:'act',revision:v.revision,action,positions}));
    return true;
  },[]);
  function leave(){
    if(socket.current?.readyState===WebSocket.OPEN)socket.current.send(JSON.stringify({type:'leave'}));
    sessionStorage.removeItem(storageKey);history.replaceState(null,'',location.pathname);exit();
  }
  const invite=new URL(location.href);
  invite.search='';invite.searchParams.set('room',view?.room || room);
  const myTurn=view?.actor===view?.player;
  let board;
  if(!view||!state){
    board=<section className="handoff"><h2>オンライン対戦</h2><p>部屋を作って、対戦相手に招待リンクを送ってください。</p>
      <button className="btn btn--primary" disabled={joining} onClick={()=>connect({type:'create'})}>部屋を作る</button>
      <label>部屋コード <input value={room} maxLength={10} onChange={e=>setRoom(e.target.value.trim().toUpperCase())}/></label>
      <button className="btn" disabled={joining || !/^[A-F0-9]{10}$/.test(room)} onClick={()=>connect({type:'join',room})}>部屋に参加</button>
      {recovery() && <button className="btn" disabled={joining} onClick={()=>connect({type:'resume',...recovery()})}>再接続</button>}
      {joining && <p role="status">対戦サーバーに接続中…</p>}
      <button className="btn" onClick={leave}>タイトルへ戻る</button></section>;
  } else if(!view.active){
    board=<section className="handoff"><h2>{state.phase==='title'?'対戦相手を招待':'相手の再接続を待っています'}</h2><p>部屋コード <strong>{view.room}</strong></p>
      {state.phase==='title' && <><label>招待リンク <input readOnly value={invite.href} onFocus={e=>e.target.select()} /></label><button className="btn" onClick={async()=>{try{await navigator.clipboard.writeText(invite.href);setCopied(true);}catch{setError('招待リンクを選択してコピーしてください。');}}}>{copied?'コピーしました':'招待リンクをコピー'}</button></>}
      <button className="btn" onClick={leave}>部屋を退出</button></section>;
  } else if(state.phase==='result'){
    board=<ResultScreen state={state} dispatch={dispatch} canRematch={myTurn}/>;
  } else if(state.phase==='capture' && (state.capture?.stage==='reveal'||myTurn)){
    board=<CapturePhase state={state} dispatch={dispatch} online deadline={view.deadline}/>;
  } else if(state.phase==='battle'){
    board=<><p className="center">{myTurn?'あなたの手番です':'相手の手番です'}</p><BattlePhase state={state} dispatch={dispatch} readOnly={!myTurn}/></>;
  } else if(state.phase==='placement' && (myTurn||state.placement?.stage==='reveal')){
    board=<PlacementPhase state={state} dispatch={dispatch} online canAct={myTurn}/>;
  } else if(state.phase==='teamComplete'){
    board=<div className="phase phase--team"><h2 className="center">チーム編成完了</h2><div className="phase__body"><TeamPanel player="P1" team={state.teams.P1}/><div className="panel team-summary">{myTurn?<button className="btn btn--primary" onClick={()=>dispatch({type:'BEGIN_PLACEMENT'})}>配置へ進む</button>:'相手が配置を開始するまでお待ちください。'}</div><TeamPanel player="P2" team={state.teams.P2}/></div></div>;
  } else {
    board=<section className="handoff"><h2>{state.phase==='capture'?'相手の回答を待っています':'相手が配置中です'}</h2>
      {state.capture?.stage==='feedback' && <p>{state.capture.lastResult?.kind==='correct'?'相手が魔獣を捕獲しました。':'相手が結果を確認しています。'}</p>}
      <p>あなたの手番になると自動で切り替わります。</p></section>;
  }
  return <main className="app"><header className="mast"><Brand/><span>オンライン対戦 {view && <b>{view.player} ・ {view.room}</b>}</span></header>
    {error && <p className="panel center" role="alert">{error}</p>}{board}</main>;
}
