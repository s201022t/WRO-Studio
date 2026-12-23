import {defaultProject,initialState,search,rect,world,safe,wrap} from './legacy/diffdrive-cad/competition/engine.mjs';
import {readFileSync} from 'node:fs';

import {bend} from './bends.mjs';

function route({robot,field,targets,strategy,network}) {
  const p=defaultProject();
  const [w,h]=field.size_mm;
  p.map={w,h};
  const [x,y,,,,yaw]=field.startPose;
  p.start={x,y,t:Math.PI/2-yaw};
  p.lines=network?.lines??[];
  p.points=network?.points??[];
  p.robot.lineSensorOffset=robot.lineSensors[0].pose[0];
  p.robot.line=5;
  let radiusX=0,radiusY=0;
  function include(pose,a,b) {
    const [u,v,,,pitch,t]=pose;
    if (pitch || pose[3] || !(a>0 && b>0)) throw Error('未対応の機体形状です');
    const c=Math.abs(Math.cos(t)),s=Math.abs(Math.sin(t));
    radiusX=Math.max(radiusX,Math.abs(u)+(c*a+s*b)/2);
    radiusY=Math.max(radiusY,Math.abs(v)+(s*a+c*b)/2);
  }
  for(const part of robot.parts) {
    include(part.pose,...part.shape.size_mm);
  }
  for(const wheel of robot.wheels) include(wheel.pose,wheel.diameter_mm.value,wheel.width_mm.value);
  Object.assign(p.robot,{body:rect(2*radiusY,2*radiusX),margin:5,track:robot.track_mm.value,
    motions:[],routeStrategy:'legacy',maxSpeed:1200,drive:5,turn:5});
  p.objects=field.objects.map(o=>{
    if(o.pose[3]||o.pose[4]) throw Error('未対応の障害物です');
    const [x,y,,,,a]=o.pose;
    return {id:o.id,poly:rect(...o.shape.size_mm).map(q=>world({x,y,t:-a},q))};
  });
  const state=initialState(p),commands=[];
  if(!safe(p,state,state.pose)) throw Error('開始位置が干渉しています');
  for(const goal of targets) {
    if(!['auto','straight','reverse','line'].includes(goal.mode)||!goal.stop||goal.action) throw Error('停止点の直進・旋回のみ対応しています');
    const [x,y]=goal.xy_mm;
    const heading=goal.yaw_rad==null?null:Math.PI/2-goal.yaw_rad;
    const direction=({auto:'auto',straight:'forward',reverse:'backward',line:'forward'})[goal.mode];
    const curved=strategy==='bend' && goal.mode==='auto' ? bend(p,state,{x,y},heading,safe,wrap) : null;
    const mode=strategy==='graph' && goal.mode==='auto'?'graph':'tank';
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
    commands.push(...r.cmds);
    state.pose=r.pose;
  }
  if(!commands.length||commands.reduce((n,c)=>n+(c.kind==='shift'?2:1),0)>32) throw Error('動作数が1〜32件の範囲外です');
  return commands.map(({kind,value,seconds,to,second,samples})=>{
    if(!['spin','tank','line','curve','shift'].includes(kind)||!Number.isFinite(value)||!value||
        Math.abs(value)>(kind==='spin'?720:5000)) throw Error('制御APIの範囲外です');
    return {kind,value,seconds,second,samples,x:to.x,y:to.y};
  });
}
try { console.log(JSON.stringify(route(JSON.parse(readFileSync(0,'utf8'))))); }
catch(error) { console.error(error.message); process.exitCode=1; }


