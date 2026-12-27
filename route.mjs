import {pathToFileURL} from 'node:url';
import {existsSync} from "node:fs";
const engine="./legacy/diffdrive-cad/competition/engine.mjs";
const {defaultProject,initialState,search,rect,world,safe,wrap,withSearchBudget}=await import(existsSync(new URL(engine,import.meta.url))?engine:"./portable.mjs");
import {readFileSync} from 'node:fs';

import {bend} from './bends.mjs';

export function project({robot,field,targets,network}) {
  const p=defaultProject();
  const [w,h]=field.size_mm;
  p.map={w,h};
  const [x,y,,,,yaw]=field.startPose;
  p.start={x,y,t:Math.PI/2-yaw};
  p.lines=network?.lines??[];
  p.points=network?.points??[];
  p.robot.lineSensorOffset=robot.lineSensors[0].pose[0];
  p.robot.line=5;
  if(network) {
    for(const point of [[x,y],...targets.map(g=>g.xy_mm)]) {
      const [xx,yy]=point;
      const edge=p.lines.find(({a,b})=>Math.abs(Math.hypot(xx-a.x,yy-a.y)+Math.hypot(xx-b.x,yy-b.y)-Math.hypot(b.x-a.x,b.y-a.y))<1e-5);
      if(!edge || p.points.some(q=>Math.hypot(q.x-xx,q.y-yy)<.01)) continue;
      const q={x:xx,y:yy,id:'target'+p.points.length,source:'line'};
      p.points.push(q);
      p.lines.push({...edge,a:q,nodeA:q.id});
      edge.b=q; edge.nodeB=q.id;
    }
  }
  let front=0,rear=0,radiusY=0;
  function include(pose,a,b) {
    const [u,v,,,pitch,t]=pose;
    if (pitch || pose[3] || !(a>0 && b>0)) throw Error('未対応の機体形状です');
    const c=Math.abs(Math.cos(t)),s=Math.abs(Math.sin(t));
    front=Math.max(front,u+(c*a+s*b)/2);
    rear=Math.max(rear,-u+(c*a+s*b)/2);
    radiusY=Math.max(radiusY,Math.abs(v)+(s*a+c*b)/2);
  }
  for(const part of robot.parts) {
    include(part.pose,...part.shape.size_mm);
  }
  for(const wheel of robot.wheels) include(wheel.pose,wheel.diameter_mm.value,wheel.width_mm.value);
  Object.assign(p.robot,{body:rect(2*radiusY,front+rear).map(q=>({...q,y:q.y+(front-rear)/2})),margin:5,track:robot.track_mm.value,
    motions:[],routeStrategy:network?'balanced':'legacy',maxSpeed:1200,drive:5,turn:5});
  p.objects=field.objects.map(o=>{
    if(o.pose[3]||o.pose[4]) throw Error('未対応の障害物です');
    const [x,y,,,,a]=o.pose;
    return {id:o.id,poly:rect(...o.shape.size_mm).map(q=>world({x,y,t:-a},q))};
  });
  return {p,front,rear,radiusY};
}

function route({robot,field,targets,strategy,network}) {
  let {p,front,rear,radiusY}=project({robot,field,targets,network});
  const movable=new Set(field.objects.filter(o=>o.dynamic).map(o=>o.id));
  const release=goal=>{
    if(!goal?.pushId) return;
    if(!movable.has(goal.pushId)||goal.mode!=='straight') throw Error('押す対象と前進指定を確認してください');
    p.objects=p.objects.filter(o=>o.id!==goal.pushId);
  };
  release(targets[0]);
  const state=initialState(p),commands=[];
  if(!safe(p,state,state.pose)) throw Error('開始位置が干渉しています');
  for(const goal of targets) {
    release(goal);
    if(goal.pushId && state.objects) state.objects=state.objects.filter(o=>o.id!==goal.pushId);
    if(!['auto','straight','reverse','line'].includes(goal.mode)||goal.action) throw Error('停止点の直進・旋回のみ対応しています');
    let [x,y]=goal.xy_mm;
    // mm丸めで生じる微小な往復旋回を避ける。車体軸への投影誤差は最大0.25 mm。
    const {x:ax,y:ay,t}=state.pose;
    const offset=(x-ax)*Math.cos(t)-(y-ay)*Math.sin(t);
    if(goal.mode!=='line' && Math.abs(offset)<=.25 && Math.hypot(x-ax,y-ay)>10) {
      x-=offset*Math.cos(t);
      y+=offset*Math.sin(t);
    }
    const heading=goal.yaw_rad==null?null:Math.PI/2-goal.yaw_rad;
    const direction=({auto:'auto',straight:'forward',reverse:'backward',line:'forward'})[goal.mode];
    const curved=strategy==='bend' && goal.mode==='auto' ? bend(p,state,{x,y},heading,safe,wrap) : null;
    const mode=goal.mode==='auto' && strategy==='graph'?'graph':goal.mode==='auto' && strategy==='auto' && network?'auto':'tank';
    const r=curved ?? search(p,state,{x,y},{mode,heading,direction});
    if(r.cmds.some(c=>c.kind==='tank' && (direction==='forward' && c.value<0 ||
        direction==='backward' && c.value>0))) throw Error('指定した進行方向に対応できません');
    if(Math.hypot(r.pose.x-x,r.pose.y-y)>.01 ||
        (heading!=null && Math.abs(wrap(r.pose.t-heading))>.0001)) throw Error('目標姿勢に到達できません');
    if(goal.mode==='line') {
      const segments=r.cmds.filter(c=>c.kind==='tank');
      if(segments.length!==1||segments[0].value<=0) throw Error('直線ライン区間を指定してください');
      segments[0].kind='line';
    }
    for(const c of r.cmds) {
      // 5%指令で実装の1動作30秒を超えないよう距離を分割する。
      const count=c.kind==='tank'?Math.ceil(Math.abs(c.value)/940):1;
      const a=commands.at(-1)?.to??state.pose;
      for(let i=1;i<=count;i++)
        commands.push(count===1?c:{...c,value:c.value/count,to:{...c.to,
          x:a.x+(c.to.x-a.x)*i/count,y:a.y+(c.to.y-a.y)*i/count}});
    }
    if(goal.stop===false) {
      const last=commands.at(-1);
      if(goal.arm || goal.pushId || goal.delivery || !r.cmds.length || !['tank','curve','shift','line'].includes(last.kind))
        throw Error('通過点には前進して連結できる区間を指定してください');
      last.through=true;
    }
    if(goal.arm) {
      const [channel,pulse,ms]=goal.arm;
      const servo=robot.servos[channel-1];
      if(!servo||channel>4||!goal.arm.every(Number.isInteger)||pulse<1000||pulse>2000||ms<40||ms>5000)
        throw Error('サーボ設定が範囲外です');
      const part=robot.parts.find(a=>a.id===servo.partId);
      const [u,v,z]=servo.anchor_mm;
      const range=Math.hypot(...servo.anchor_mm.map((x,i)=>x-part.pose[i]))+Math.hypot(...part.shape.size_mm)/2;
      // 未知の負荷、連続回転にも対応するため駆動後は全回転範囲を保守的に占有。
      front=Math.max(front,u+range);
      rear=Math.max(rear,range-u);
      radiusY=Math.max(radiusY,Math.abs(v)+range);
      p.robot.body=rect(2*radiusY,front+rear).map(q=>({...q,y:q.y+(front-rear)/2}));
      if(!safe(p,state,r.pose)) throw Error('アームの可動域に干渉があります');
      commands.push({kind:'arm',value:channel,second:pulse,seconds:ms/1000,to:r.pose});
    }
    state.pose=r.pose;
  }
  if(!commands.length||commands.reduce((n,c)=>n+(c.kind==='shift'?2:1),0)>32) throw Error('動作数が1〜32件の範囲外です');
  commands.forEach((c,i)=>{
    const next=commands[i+1];
    const forward=q=>q && (['curve','shift','line'].includes(q.kind) || (q.kind==='tank' && q.value>0));
    if(c.through && (!forward(c) || !forward(next) || (c.kind==='line' && next.kind!=='line')))
      throw Error('通過点では前進同士、ラインからはライン同士のみ連結できます');
  });
  return commands.map(({kind,value,seconds,to,second,samples,through})=>{
    if(!['spin','tank','line','curve','shift','arm'].includes(kind)||!Number.isFinite(value)||!value||
        Math.abs(value)>(kind==='spin'?720:5000)) throw Error('制御APIの範囲外です');
    if(kind==='tank'||kind==='spin') {
      const distance=Math.abs(value)*(kind==='spin'?Math.PI*robot.track_mm.value/360:1);
      seconds=Math.max(.2,distance*1.875/60,Math.sqrt(5.774*distance/2500),Math.cbrt(60*distance/30000))+.07;
    }
    return {kind,value,seconds,second,samples,through,x:to.x,y:to.y};
  });
}
if (pathToFileURL(process.argv[1]).href===import.meta.url) try {
  const request=JSON.parse(readFileSync(0,'utf8'));
  const result=request.variants ? request.variants.map(variant=>{
    try { return {commands:withSearchBudget?withSearchBudget(1250,()=>route({...request,...variant})):route({...request,...variant})}; }
    catch(error) { return {error:error.message}; }
  }) : route(request);
  console.log(JSON.stringify(result));
}
catch(error) { console.error(error.message); process.exitCode=1; }


