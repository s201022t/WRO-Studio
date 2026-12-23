// Extensible *declarative* registry: no evaluation of user-supplied code.
// Coordinates: local +Y forward, +X right; positive angle clockwise.
export const MODELS = Object.freeze({
 arc:{label:'円弧・半円',name:'arc',args:['radius','angle','pwm','brake']},
 shift:{label:'S字・平行移動',name:'shift',args:['forward','lateral','pwm','brake']},
 tank_turn:{label:'直進＋円弧旋回',name:'tank_turn',args:['distance','angle','radius','pwm','brake']},
 corner:{label:'直進＋円弧＋直進',name:'corner',args:['d1','angle','radius','d2','pwm','brake']},
});
export const defaultMotions=()=>Object.keys(MODELS).map(model=>({id:model,model,name:MODELS[model].name,enabled:false,calibrated:false}));
export function validateMotions(items){
 if(!Array.isArray(items)||items.length>32)throw Error('移動関数の登録数が不正です（最大32件）');
 const ids=new Set(),names=new Set();
 for(const e of items){if(!e||typeof e.id!=='string'||!e.id||ids.has(e.id)||!Object.hasOwn(MODELS,e.model)||typeof e.name!=='string'||! /^(?:[A-Za-z_][\w]*::)*[A-Za-z_][\w]*$/.test(e.name)||names.has(e.name)||typeof e.enabled!=='boolean'||typeof e.calibrated!=='boolean')throw Error('移動関数の設定が不正です（名前の重複を含む）');ids.add(e.id);names.add(e.name);}
 return items;
}
export const enabledMotions=r=>(r.motions||[]).filter(e=>e.enabled&&Object.hasOwn(MODELS,e.model));
const wrap=t=>Math.atan2(Math.sin(t),Math.cos(t));
const rad=d=>d*Math.PI/180, deg=r=>r*180/Math.PI;
export function segmentPose(from,seg,u){
 const theta=seg.angle*u, len=seg.length*u;
 if(Math.abs(seg.angle)<1e-10)return {x:from.x+Math.sin(from.t)*len,y:from.y+Math.cos(from.t)*len,t:from.t};
 const r=seg.length/seg.angle;
 return {x:from.x+r*(Math.cos(from.t)-Math.cos(from.t+theta)),y:from.y+r*(Math.sin(from.t+theta)-Math.sin(from.t)),t:wrap(from.t+theta)};
}
const straight=d=>({length:d,angle:0}),arc=(r,a)=>({length:r*Math.abs(a),angle:a});
export function segmentsFor(model,v){
 if(model==='arc')return [arc(v.radius,rad(v.angle))];
 if(model==='shift'){const x=v.lateral,y=v.forward,R=(x*x+y*y)/(4*Math.abs(x)),a=Math.sign(x)*2*Math.atan2(Math.abs(x),y);return [arc(R,a),arc(R,-a)];}
 if(model==='tank_turn')return [straight(v.distance),arc(v.radius,rad(v.angle))].filter(s=>s.length>1e-6);
 if(model==='corner')return [straight(v.d1),arc(v.radius,rad(v.angle)),straight(v.d2)].filter(s=>s.length>1e-6);
 throw Error('未対応の運動モデル');
}
export function motionPose(c,u){let remaining=Math.max(0,Math.min(1,u))*c.distance,pose=c.from;for(const seg of c.segments){if(remaining<=seg.length)return segmentPose(pose,seg,remaining/seg.length);remaining-=seg.length;pose=segmentPose(pose,seg,1);}return c.to;}
export function motionPolyline(c,spacing=12){const n=Math.max(2,Math.ceil(c.distance/spacing));return Array.from({length:n+1},(_,i)=>motionPose(c,i/n));}
// Candidate geometry; the engine separately verifies every footprint along it.
export function motionCandidates(robot,start,goal,heading){
 const entries=enabledMotions(robot),dx=goal.x-start.x,dy=goal.y-start.y,x=dx*Math.cos(start.t)-dy*Math.sin(start.t),y=dx*Math.sin(start.t)+dy*Math.cos(start.t),D=Math.hypot(x,y),out=[];
 if(D<10)return out;
 const minR=Math.max(robot.track/2,robot.motionMinRadius??90),head=heading==null?null:wrap(heading-start.t);
 const add=(model,v)=>{for(const entry of entries.filter(e=>e.model===model)){
  const segments=segmentsFor(model,v);if(!segments.length||segments.some(s=>!Number.isFinite(s.length)||s.length<=0||Math.abs(s.angle)>Math.PI+1e-7||(Math.abs(s.angle)>1e-9&&s.length/Math.abs(s.angle)<minR-1e-7)))continue;
  let pose=start;for(const seg of segments)pose=segmentPose(pose,seg,1);
  if(Math.hypot(pose.x-goal.x,pose.y-goal.y)>.001||(heading!=null&&Math.abs(wrap(pose.t-heading))>1e-6))continue;
  out.push({entry,params:v,segments,pose:{...goal,t:pose.t}});
 }};
 if(Math.abs(x)>1&&y>=-1e-7){const a=2*Math.atan2(x,Math.max(0,y)),R=D*D/(2*Math.abs(x));add('arc',{radius:R,angle:deg(a)});if(head==null||Math.abs(head)<1e-7)add('shift',{forward:Math.max(0,y),lateral:x});}
 // Solve tangent straight lengths for a finite, deterministic set of end headings.
 const bearings=head==null?[Math.PI/2,-Math.PI/2,Math.PI/4,-Math.PI/4,3*Math.PI/4,-3*Math.PI/4,Math.atan2(x,y)]:[head];
 for(const a of bearings){if(Math.abs(a)<.08||Math.abs(a)>Math.PI+1e-7)continue;const sign=Math.sign(a),cx=sign*(1-Math.cos(a)),cy=Math.sin(Math.abs(a));
  const R=x/cx,d=y-R*cy;if(R>=minR&&d>=-1e-7)add('tank_turn',{distance:Math.max(0,d),radius:R,angle:deg(a)});
  if(Math.abs(Math.sin(a))<.01)continue;
  for(const R of [...new Set([minR,minR*1.5,minR*2,minR*3,D/4,D/2])]){if(R<minR)continue;const d2=(x-R*cx)/Math.sin(a),d1=y-R*cy-d2*Math.cos(a);if(d1>=-1e-7&&d2>=-1e-7)add('corner',{d1:Math.max(0,d1),d2:Math.max(0,d2),radius:R,angle:deg(a)});}
 }
 return out;
}
