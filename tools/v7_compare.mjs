// V7本体を同じ入力で呼ぶ。V7の所要時間は独自モデルでの予測。
import {readFileSync} from 'node:fs';
import {project} from '../route.mjs';
import {defaultProject,initialState,search} from '../legacy/diffdrive-cad/competition/engine.mjs';
const input=JSON.parse(readFileSync(0,'utf8'));
const {p}=project(input);
Object.assign(p.robot,{drive:input.percent,turn:input.percent,routeStrategy:'balanced',
  motionMinRadius:p.robot.track,motions:defaultProject().robot.motions.map(m=>({...m,enabled:['arc','shift'].includes(m.model)}))});
const state=initialState(p),steps=[];
let joins=true;
for(const target of input.targets) {
  const [x,y]=target.xy_mm;
  const leg=search(p,state,{x,y},{mode:'auto',direction:'auto',heading:Math.PI/2-target.yaw_rad});
  if(Math.hypot(leg.pose.x-x,leg.pose.y-y)>.01) throw Error('V7終点不一致');
  if(state.via && (leg.cmds[0].kind==='spin'||leg.cmds[0].value<0)) joins=false;
  state.via=!target.stop;
  if(state.via && (leg.cmds.at(-1).kind==='spin'||leg.cmds.at(-1).value<0)) joins=false;
  steps.push(...leg.cmds.map(c=>({kind:c.model??c.kind,seconds:c.seconds})));
  state.pose=leg.pose;
}
console.log(JSON.stringify({steps,joins}));
