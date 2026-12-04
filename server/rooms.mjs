import { randomBytes, randomInt } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { applyAction, createInitialState } from '../dist/engine.mjs';

const players = ['P1','P2'];
const send = (ws, data) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); };
const code = () => randomBytes(5).toString('hex').toUpperCase();
const seed = () => randomInt(2 ** 31);
const connected = room => players.every(p => room.seats[p]?.ws?.readyState === WebSocket.OPEN);

function playerView(state, player) {
  const view = structuredClone(state);
  view.rngState = 0;
  const pl = view.placement;
  if (pl && pl.stage !== 'reveal') {
    const other = player === 'P1' ? 'P2' : 'P1';
    pl.drafts[other] = {flag:null, monsters:{}};
  }
  const cap = view.capture;
  if (cap && cap.stage !== 'reveal') {
    const visible = new Set(Object.values(cap.capturedBy));
    if (cap.stage === 'feedback') visible.add(cap.lastResult?.defId);
    const targetSlot = cap.candidates.indexOf(cap.target);
    cap.candidates = cap.candidates.map((id,i) => visible.has(id) ? id : 'slot-'+i);
    cap.target = cap.candidates[targetSlot] ?? null;
    cap.remaining = [];
  }
  return view;
}

function actor(state) {
  if (state.phase === 'capture') return state.capture.stage === 'feedback' ? state.capture.lastResult.player : state.capture.currentPlayer;
  if (state.phase === 'placement' && state.placement.stage !== 'reveal') return state.placement.current;
  if (state.phase === 'battle') return state.battle.current;
  return 'P1';
}

export function memoriaSockets() {
  const wss = new WebSocketServer({noServer:true,maxPayload:2048,perMessageDeflate:false});
  const rooms = new Map();
  function broadcast(room) {
    for (const p of players) send(room.seats[p]?.ws,{type:'view',state:playerView(room.state,p), revision:room.revision,
      active:connected(room), actor:actor(room.state), deadline:room.deadline, room:room.code, player:p});
  }
  function clearTimer(room) {
    clearTimeout(room.timer);
    room.timer=null;
    room.deadline=null;
  }
  function update(room,next) {
    clearTimer(room);
    room.state=next;
    room.revision++;
    const cap=next.phase==='capture' && next.capture;
    if (cap && ['answer','reveal'].includes(cap.stage)) {
      const delay=1000*(cap.stage==='reveal'?next.config.revealSeconds:next.config.answerSeconds);
      arm(room,delay);
    }
    broadcast(room);
  }
  function arm(room,delay) {
    room.deadline=Date.now()+delay;
    room.timer=setTimeout(()=>expire(room),delay);
  }
  function expire(room) {
    const cap=room.state.capture;
    update(room,applyAction(room.state,cap.stage==='reveal'?{type:'END_REVEAL'}:{type:'CAPTURE_TIMEOUT',player:cap.currentPlayer}));
  }
  function dispose(room) {
    rooms.delete(room.code);
    clearTimer(room);
    clearTimeout(room.cleanup);
    for (const p of players) room.seats[p]?.ws?.close(1000,'room closed');
  }
  wss.on('connection',ws=>{
    let room,player,windowStart=Date.now(),messages=0;
    const hello=setTimeout(()=>{if(!room)ws.close(1008,'join timeout');},10000);
    ws.on('error',()=>ws.terminate());
    ws.on('pong',()=>{ws.alive=true;});
    ws.on('message',raw=>{
      try {
        if(Date.now()-windowStart>1000){windowStart=Date.now();messages=0;}
        if(++messages>40){ws.close(1008,'rate limit');return;}
        const msg=JSON.parse(raw);
        if(!room) {
          let candidate,seat;
          if(msg.type==='create') {
            if(rooms.size>=100)throw Error('満室です。時間を置いてお試しください。');
            candidate={code:code(),seats:{},state:createInitialState(seed()),revision:0,deadline:null};
            while(rooms.has(candidate.code))candidate.code=code();
            rooms.set(candidate.code,candidate);seat='P1';
          } else {
            candidate=rooms.get(msg.room);
            if(!candidate)throw Error('部屋が見つかりません。');
            if(msg.type==='resume') seat=players.find(p=>candidate.seats[p]?.token===msg.token && typeof msg.token==='string');
            else if(msg.type==='join' && !candidate.seats.P2) seat='P2';
            if(!seat)throw Error('この部屋には参加できません。');
          }
          room=candidate;player=seat;
          const old=room.seats[player];
          const token=old?.token ?? randomBytes(24).toString('hex');
          room.seats[player]={token,ws};
          old?.ws?.close(1000,'session replaced');
          clearTimeout(hello);
          send(ws,{type:'seat',player,room:room.code,token});
          if(connected(room)) {
            clearTimeout(room.cleanup);
            if(room.state.phase==='title'){update(room,applyAction(room.state,{type:'START_GAME'}));return;}
            if(room.pausedMs!=null){arm(room,room.pausedMs);room.pausedMs=null;}
          } else if(room.state.phase==='title' && !room.cleanup) room.cleanup=setTimeout(()=>dispose(room),600000);
          broadcast(room);return;
        }
        if(room.seats[player].ws!==ws || !rooms.has(room.code)) return;
        if(msg.type==='leave'){dispose(room);return;}
        if(!connected(room) || msg.revision!==room.revision || msg.type!=='act')return;
        if(room.deadline && Date.now()>=room.deadline){expire(room);return;}
        const a=msg.action;
        const s=room.state;
        if(actor(s)!==player || !a || ('player' in a && a.player!==player))throw Error('相手の手番です。');
        if(!['SUBMIT_ANSWER','ACK_CAPTURE_RESULT','BEGIN_PLACEMENT','START_PLACING','CONFIRM_PLACEMENT','START_BATTLE','MOVE','PASS','REMATCH'].includes(a.type))throw Error('操作できません。');
        if(a.type==='SUBMIT_ANSWER' && (typeof a.answer!=='string'|| !/^[UDLR]{1,5}$/.test(a.answer)||a.answer.length!==s.capture?.rank))throw Error('経路を確認してください。');
        let next=s;
        if(a.type==='CONFIRM_PLACEMENT') {
          const items=['flag',...s.teams[player]];
          for(const item of items) {
            const pos=msg.positions?.[item];
            if(!Number.isInteger(pos?.x)||!Number.isInteger(pos?.y))throw Error('配置を確認してください。');
            next=applyAction(next,{type:'PLACE_ITEM',player,item,pos:{x:pos.x,y:pos.y}});
          }
        }
        if(a.type==='REMATCH')a.seed=seed();
        update(room,applyAction(next,a));
      } catch(err) {send(ws,{type:'error',message:err.message});}
    });
    ws.on('close',()=>{
      clearTimeout(hello);
      if(!room || !rooms.has(room.code) || room.seats[player].ws!==ws)return;
      room.seats[player].ws=null;
      if(room.deadline!=null)room.pausedMs=Math.max(1,room.deadline-Date.now());
      clearTimer(room);clearTimeout(room.cleanup);
      room.cleanup=setTimeout(()=>dispose(room),120000);
      broadcast(room);
    });
  });
  const heartbeat=setInterval(()=>{for(const ws of wss.clients){if(ws.alive===false){ws.terminate();continue;}ws.alive=false;ws.ping();}},30000);
  heartbeat.unref();
  return {wss, close(){clearInterval(heartbeat);for(const room of rooms.values())dispose(room);for(const ws of wss.clients)ws.terminate();wss.close();}};
}
