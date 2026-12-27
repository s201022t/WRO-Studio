import {defaultMotions,enabledMotions,validateMotions,MODELS,motionCandidates,motionPose,motionPolyline} from './motion-library.mjs';
export {motionPose,motionPolyline};
// World: millimetres, origin bottom-left, clockwise radians from +Y.
export const rad=d=>d*Math.PI/180, deg=r=>r*180/Math.PI;
export const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export const round=n=>Math.round(n*1000000)/1000000;
// All searches run synchronously inside a dedicated worker. Bound each action,
// including all via points and arm candidates, by a shared wall-clock budget.
let deadline=Infinity;
class SearchTimeout extends Error {constructor(){super('経路探索の時間上限に達しました。経由点や機体外形を確認してください。');this.name='SearchTimeout';}}
export function withSearchBudget(ms,fn){const previous=deadline;deadline=Math.min(previous,performance.now()+ms);try{return fn();}finally{deadline=previous;}}
function checkBudget(){if(performance.now()>deadline)throw new SearchTimeout();}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y), EPS=1e-7;
export const rect=(w,h)=>[{x:-w/2,y:-h/2},{x:w/2,y:-h/2},{x:w/2,y:h/2},{x:-w/2,y:h/2}];
export const world=(p,q)=>({x:p.x+q.x*Math.cos(p.t)+q.y*Math.sin(p.t),y:p.y-q.x*Math.sin(p.t)+q.y*Math.cos(p.t)});
export const local=(p,q)=>world({x:0,y:0,t:-p.t},{x:q.x-p.x,y:q.y-p.y});
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
function on(a,b,p){return Math.abs(cross(a,b,p))<EPS&&p.x>=Math.min(a.x,b.x)-EPS&&p.x<=Math.max(a.x,b.x)+EPS&&p.y>=Math.min(a.y,b.y)-EPS&&p.y<=Math.max(a.y,b.y)+EPS;}
function intersects(a,b,c,d){return (cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);}
export function inside(p,poly){let yes=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if(on(a,b,p))return true;if((a.y>p.y)!=(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)yes=!yes;}return yes;}
export function validPolygon(p){if(p.length<3||p.some(v=>!Number.isFinite(v.x)||!Number.isFinite(v.y)))return false;let area=0;for(let i=0;i<p.length;i++){let a=p[i],b=p[(i+1)%p.length];if(dist(a,b)<EPS)return false;area+=a.x*b.y-b.x*a.y;for(let j=i+2;j<p.length;j++){if(i===0&&j===p.length-1)continue;if(intersects(a,b,p[j],p[(j+1)%p.length]))return false;}}return Math.abs(area)>2;}
function pointSeg(p,a,b){const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);}
function bounds(p){return {x0:Math.min(...p.map(v=>v.x)),x1:Math.max(...p.map(v=>v.x)),y0:Math.min(...p.map(v=>v.y)),y1:Math.max(...p.map(v=>v.y))};}
export function overlap(a,b,m=0){const A=bounds(a),B=bounds(b);if(A.x1+m<B.x0||B.x1+m<A.x0||A.y1+m<B.y0||B.y1+m<A.y0)return false;if(inside(a[0],b)||inside(b[0],a))return true;for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++){let p=a[i],q=a[(i+1)%a.length],r=b[j],s=b[(j+1)%b.length];if(intersects(p,q,r,s)||Math.min(pointSeg(p,r,s),pointSeg(q,r,s),pointSeg(r,p,q),pointSeg(s,p,q))<=m)return true;}return false;}
export function defaultProject(){return {version:1,map:{name:'WRO2026 Senior',image:'/assets/aistudio/WRO2026Senior_ed8a2918.png',w:2362,h:1143},start:{x:195,y:190,t:0},robot:{body:rect(190,225),margin:10,track:158,maxSpeed:420,accel:900,drive:70,turn:55,line:65,grid:35,lineWeight:0.7,lineReturnExtraSeconds:2.5,motions:defaultMotions(),motionMinRadius:90,motionLateralAccel:500,motionReversePenalty:2.5,routeStrategy:'balanced',motionTurnPenalty:0.08,lineDetourSeconds:2.5,driveFn:'tank',turnFn:'spin',lineFn:'line',apiProfile:'wro2026',tankMinPower:100,tlineFn:'tline',tlineLFn:'tlineL',tlineRFn:'tlineR',eventStops:false,endSensorOffset:29,endSensorLeft:25,endSensorRight:25,lineWidth:20,eventLead:25,eventBrakeMm:0,eventInitial:100,lineSensorOffset:29,arms:Array.from({length:4},(_,i)=>({id:i+1,x:0,y:160,anchorX:0,anchorY:80,sweepWidth:20,grab:'',release:'',seconds:0.7,calibrated:false}))},objects:[],lines:[],points:[],actions:[]};}
export function initialState(p){return {pose:{...p.start},objects:p.objects.map(o=>({...o,poly:o.poly.map(v=>({...v}))})),held:{}};}
function armEnvelope(arm){const x=arm.anchorX??0,y=arm.anchorY??0,dx=arm.x-x,dy=arm.y-y,d=Math.hypot(dx,dy),w=(arm.sweepWidth??20)/2;let nx=d?dy/d*w:w,ny=d?-dx/d*w:0;return [{x:x+nx,y:y+ny},{x:arm.x+nx,y:arm.y+ny},{x:arm.x-nx,y:arm.y-ny},{x:x-nx,y:y-ny}];}
export function footprints(p,s,pose=s.pose){return [p.robot.body.map(v=>world(pose,v)),...Object.entries(s.held).flatMap(([id,o])=>{let arm=p.robot.arms.find(a=>a.id===+id);return [o.local.map(v=>world(pose,v)),...(arm?[armEnvelope(arm).map(v=>world(pose,v))]:[])];})];}
function armClear(p,s,pose,arm,targetId){let poly=armEnvelope(arm).map(v=>world(pose,v));let m=p.robot.margin;if(poly.some(v=>v.x<m||v.y<m||v.x>p.map.w-m||v.y>p.map.h-m))return false;if(s.objects.some(o=>o.id!==targetId&&overlap(poly,o.poly,m)))return false;return !Object.entries(s.held).some(([id,o])=>+id!==arm.id&&overlap(poly,o.local.map(v=>world(pose,v)),m));}
export function safe(p,s,pose,extra=0){const m=p.robot.margin+extra;for(const poly of footprints(p,s,pose)){if(poly.some(v=>v.x<m||v.y<m||v.x>p.map.w-m||v.y>p.map.h-m))return false;for(const o of s.objects)if(overlap(poly,o.poly,m))return false;}return true;}
function duration(d,v,a){d=Math.abs(d);return d<v*v/a?2*Math.sqrt(d/a):d/v+v/a;}
function command(p,kind,from,to,value,other={}){const r=p.robot, power=kind==='spin'?r.turn:kind==='line'?r.line:r.drive;const d=kind==='spin'?Math.abs(rad(value))*r.track/2:Math.abs(value);return {kind,from:{...from},to:{...to},value,power,distance:d,velocity:r.maxSpeed*power/100,accel:r.accel,seconds:duration(d,r.maxSpeed*power/100,r.accel),...other};}
// Every generated straight/rotation is sampled; padding covers motion between samples.
function sweep(p,s,a,b,turn){const radius=Math.max(...footprints(p,s,{x:0,y:0,t:0}).flat().map(v=>Math.hypot(v.x,v.y)));const delta=wrap(b.t-a.t),length=turn?Math.abs(delta)*radius:dist(a,b),n=Math.max(1,Math.ceil(length/7));for(let i=0;i<=n;i++){if(i%16===0)checkBudget();let k=i/n;if(!safe(p,s,{x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k,t:a.t+(turn?delta*k:0)},length/n/2+0.01))return false;}return true;}
// Continuous straight line coverage in the commanded travel direction. The
// sensor is ahead of the axle; stop tracing before the last verified black pixel.
function traceLength(p,a,b){const d=dist(a,b);if(d<35)return 0;const ux=(b.x-a.x)/d,uy=(b.y-a.y)/d,off=p.robot.lineSensorOffset;let intervals=[];
for(const l of p.lines){if(l.enabled===false)continue;const dx=l.b.x-l.a.x,dy=l.b.y-l.a.y,len=Math.hypot(dx,dy);if(!len||Math.abs(ux*dy-uy*dx)/len>.002)continue;const side=q=>Math.abs((q.x-a.x)*uy-(q.y-a.y)*ux);if(Math.max(side(l.a),side(l.b))>5)continue;const proj=q=>(q.x-a.x)*ux+(q.y-a.y)*uy;let x=proj(l.a)-off,y=proj(l.b)-off;intervals.push([Math.min(x,y),Math.max(x,y)]);}
intervals.sort((x,y)=>x[0]-y[0]);let end=0;for(const [lo,hi] of intervals){if(lo>end+1.5)break;if(hi>=end)end=Math.max(end,hi);}return Math.max(0,Math.min(d,end));}
function lineEligible(p,a,b){return traceLength(p,a,b)>=dist(a,b)-.01&&dist(a,b)>=35;}
export function connect(p,s,a,b,reverse=false,mode='auto',endHeading=null){checkBudget();const cmds=[];let cur={...a};const d=dist(a,b);if(d>0.001){let t=wrap(Math.atan2(b.x-a.x,b.y-a.y)+(reverse?Math.PI:0)),v=wrap(t-cur.t);if(Math.abs(v)>1e-6){let next={...cur,t};if(!sweep(p,s,cur,next,true))return null;cmds.push(command(p,'spin',cur,next,deg(v)));cur=next;}let next={x:b.x,y:b.y,t};if(!sweep(p,s,cur,next,false))return null;let traced=!reverse&&mode!=='tank'?traceLength(p,cur,next):0;if(mode==='line'&&traced<d-.01)return null;if(traced>=35){let mid=traced>=d-.01?next:{x:cur.x+(next.x-cur.x)*traced/d,y:cur.y+(next.y-cur.y)*traced/d,t};cmds.push(command(p,'line',cur,mid,traced));if(d-traced>.01)cmds.push(command(p,'tank',mid,next,d-traced));}else cmds.push(command(p,'tank',cur,next,reverse?-d:d));cur=next;}
if(endHeading!==null){let t=wrap(endHeading),v=wrap(t-cur.t);if(Math.abs(v)>1e-6){let next={...cur,t};if(!sweep(p,s,cur,next,true))return null;cmds.push(command(p,'spin',cur,next,deg(v)));cur=next;}}return {pose:cur,cmds,cost:cmds.reduce((a,c)=>a+c.seconds*(c.kind==='line'?p.robot.lineWeight:1),0)};}
// Prefer a collision-checked forward trace to long blind reverse travel when
// its extra physical time is within the configured budget.  Do not override
// explicit drive mode/direction, and do not reward detours merely for tracing.
function chooseDirect(p,s,start,goal,heading,candidates,mode,dir){
 const ranked=candidates.filter(Boolean).sort((a,b)=>a.cost-b.cost);
 const best=ranked[0];if(!best||mode!=='auto'||dir!=='auto')return best;
 const reverse=best.cmds.filter(c=>c.kind==='tank'&&c.value<0).reduce((v,c)=>v+c.distance,0);
 const budget=p.robot.lineReturnExtraSeconds??2.5;
 if(reverse<150||budget<=0)return best;
 const seconds=e=>coalesceStraight(p,e.cmds).reduce((v,c)=>v+c.seconds,0);
 const alternatives=ranked.filter(e=>!e.cmds.some(c=>c.kind==='tank'&&c.value<0)&&e.cmds.filter(c=>c.kind==='line').reduce((v,c)=>v+c.distance,0)>=reverse*.8);
 // A turn may be obstructed at the start. Try a short straight retreat on
 // the same axis, then turn and trace; keep the original collision margins.
 // Never add this manoeuvre if there is no confirmed line to follow.
 const distance=dist(start,goal),axis=wrap(Math.atan2(goal.x-start.x,goal.y-start.y)-start.t);
 if(!alternatives.length && Math.abs(Math.abs(axis)-Math.PI)<1e-6 && distance>=150 && traceLength(p,start,goal)>=distance*.8){
  for(const retreat of [10,20,35,50,70]){
   if(retreat>=distance*.2)break;
   const mid={x:start.x+(goal.x-start.x)*retreat/distance,y:start.y+(goal.y-start.y)*retreat/distance};
   const back=connect(p,s,start,mid,true,'tank');if(!back)continue;
   const forward=connect(p,s,back.pose,goal,false,'auto',heading);if(!forward)continue;
   if(forward.cmds.filter(c=>c.kind==='line').reduce((v,c)=>v+c.distance,0)<distance*.75)continue;
   alternatives.push({pose:forward.pose,cmds:[...back.cmds,...forward.cmds],cost:back.cost+forward.cost});
  }
 }
 const alternative=alternatives.sort((a,b)=>seconds(a)-seconds(b))[0];
 return alternative&&seconds(alternative)<=seconds(best)+budget?alternative:best;
}
class Heap{a=[];push(x){let a=this.a,i=a.length;a.push(x);while(i){let j=(i-1)>>1;if(a[j].f<=x.f)break;a[i]=a[j];i=j;}a[i]=x;}pop(){let a=this.a,r=a[0],x=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let j=i*2+1;if(j+1<a.length&&a[j+1].f<a[j].f)j++;if(a[j].f>=x.f)break;a[i]=a[j];i=j;}a[i]=x;}return r;}}
// Graph candidates preserve exact map node positions, including at turns.
// Every edge is checked by the same swept-footprint validator as normal driving.
function graphRoute(p,s,goal,heading,dir,loose=false){const nodes=(p.points||[]).filter(n=>n.source==='line'),byId=new Map(nodes.map(n=>[n.id,n]));if(!nodes.length)return null;const adj=new Map();for(const l of p.lines){if(l.enabled===false||!byId.has(l.nodeA)||!byId.has(l.nodeB))continue;for(const [a,b] of [[l.nodeA,l.nodeB],[l.nodeB,l.nodeA]]){if(!adj.has(a))adj.set(a,[]);adj.get(a).push(byId.get(b));}}
const start=s.pose, revs=dir==='forward'?[false]:dir==='backward'?[true]:[false,true], near=(q)=>nodes.filter(n=>adj.has(n.id)).sort((a,b)=>dist(q,a)-dist(q,b)).slice(0,8), ends=new Set(near(goal).map(n=>n.id)), startExact=nodes.find(n=>dist(start,n)<.01), goalExact=nodes.find(n=>dist(goal,n)<.01);let heap=new Heap(),seen=new Map(),best=null;
const push=(node,e,prev)=>{const g=(prev?.g||0)+e.cost,used=(prev?.used||0)+e.cmds.filter(c=>c.kind==='line').reduce((v,c)=>v+c.distance,0),k=node.id+':'+Math.round(wrap(e.pose.t)*1000)+':'+Number(used>0);if(g>=(seen.get(k)??Infinity)-EPS)return;seen.set(k,g);heap.push({node,pose:e.pose,g,f:g,k,prev,edge:e.cmds,used});};
for(const n of startExact&&!loose?[startExact]:near(start)){for(const rev of revs){let e=connect(p,s,start,n,rev,'auto');if(e)push(n,e,null);}}
let iter=0;while(heap.a.length&&iter++<600){checkBudget();let n=heap.pop();if(n.g>seen.get(n.k)+EPS)continue;if(best&&n.g>=best.cost)break;
if(ends.has(n.node.id)&&(!goalExact||n.node.id===goalExact.id)){for(const rev of revs){let e=connect(p,s,n.pose,goal,rev,'auto',heading);if(!e||(dir!=='backward'&&!n.used&&!e.cmds.some(c=>c.kind==='line')))continue;let cost=n.g+e.cost;if(best&&cost>=best.cost)continue;let chunks=[e.cmds];for(let q=n;q;q=q.prev)chunks.push(q.edge);best={pose:e.pose,cost,cmds:chunks.reverse().flat()};}}
for(const q of adj.get(n.node.id)||[]){for(const rev of revs){let e=connect(p,s,n.pose,q,rev,'auto');if(e)push(q,e,n);}}}
return best;}
// Heading-aware graph search. Exact goal + line entry/exit nodes coexist with the lattice.
function legacySearch(p,s,goal,opts={}){const start=s.pose,grid=p.robot.grid,mode=opts.mode||'auto',heading=opts.heading??null,dir=opts.direction||'auto';if(!safe(p,s,start))throw Error('開始位置が壁・物体と干渉しています');const revs=dir==='forward'?[false]:dir==='backward'?[true]:[false,true];if(heading!==null&&!safe(p,s,{...goal,t:heading}))throw Error('停止姿勢が干渉しています');const direct=chooseDirect(p,s,start,goal,heading,revs.map(reverse=>connect(p,s,start,goal,reverse,mode,heading)),mode,dir);if(direct&&(mode!=='auto'||!p.lines.some(l=>l.enabled!==false)||direct.cmds.some(c=>c.kind==='line')))return direct;const graph=mode==='auto'?graphRoute(p,s,goal,heading,dir):null;if(graph){const fixed=(p.points||[]).some(n=>n.source==='line'&&dist(n,goal)<.01);if(!direct||graph.cost<=direct.cost*(fixed?1.8:1.0))return graph;}if(direct&&(p.points||[]).some(n=>n.source==='line'))return direct;const he=q=>dist(q,goal)/(p.robot.maxSpeed*Math.max(p.robot.drive,p.robot.line)/100)*Math.min(1,p.robot.lineWeight);const heap=new Heap(),seen=new Map(),key=q=>`${Math.round(q.x*10)},${Math.round(q.y*10)},${Math.round(wrap(q.t)*100)}`;let best=direct?{pose:direct.pose,g:direct.cost,prev:null,edge:direct.cmds}:null;const entries=[];
for(const l of p.lines.filter(l=>l.enabled!==false)){for(const sign of [1,-1]){const t=Math.atan2(l.b.x-l.a.x,l.b.y-l.a.y)+(sign<0?Math.PI:0),dx=Math.sin(t)*p.robot.lineSensorOffset,dy=Math.cos(t)*p.robot.lineSensorOffset;let a={x:l.a.x-dx,y:l.a.y-dy},b={x:l.b.x-dx,y:l.b.y-dy};let dx2=b.x-a.x,dy2=b.y-a.y;for(const q of [start,goal]){let z=Math.max(0,Math.min(1,((q.x-a.x)*dx2+(q.y-a.y)*dy2)/(dx2*dx2+dy2*dy2||1)));entries.push({x:a.x+z*dx2,y:a.y+z*dy2});}entries.push(a,b);}}
if(mode==='auto'&&dir!=='backward'&&!(p.points||[]).some(n=>n.source==='line')){const near=[...entries].sort((a,b)=>Math.min(dist(start,a),dist(goal,a))-Math.min(dist(start,b),dist(goal,b))).slice(0,24);for(const a of near){for(const b of near){if(!lineEligible(p,a,b))continue;const e1=revs.map(r=>connect(p,s,start,a,r,'tank')).filter(Boolean).sort((u,v)=>u.cost-v.cost)[0];if(!e1)continue;const e2=connect(p,s,e1.pose,b,false,'line');if(!e2)continue;const e3=revs.map(r=>connect(p,s,e2.pose,goal,r,'auto',heading)).filter(Boolean).sort((u,v)=>u.cost-v.cost)[0];if(!e3)continue;const g=e1.cost+e2.cost+e3.cost;if(!best||g<best.g)best={pose:e3.pose,g,prev:null,edge:[...e1.cmds,...e2.cmds,...e3.cmds]};}}if(best)return {pose:best.pose,cmds:best.edge,cost:best.g};}
heap.push({pose:start,g:0,f:he(start)*2.4,prev:null,edge:[]});seen.set(key(start),0);let iterations=0;
while(heap.a.length&&iterations++<2500){checkBudget();const n=heap.pop();if(n.g>seen.get(key(n.pose))+EPS)continue;if(best&&iterations>100)break;if(best&&n.g+he(n.pose)>=best.g-1e-6)continue;for(const reverse of revs){const end=connect(p,s,n.pose,goal,reverse,mode,heading);if(end&&(!best||n.g+end.cost<best.g)){best={pose:end.pose,g:n.g+end.cost,prev:n,edge:end.cmds};}}
if(best&&!direct)break;if(mode==='line')continue;let x=Math.round(n.pose.x/grid),y=Math.round(n.pose.y/grid);const neighbors=[];for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){if(!i&&!j)continue;neighbors.push({x:(x+i)*grid,y:(y+j)*grid});}if(mode==='auto'){const nearby=entries.map(q=>({q,d:dist(q,n.pose)})).sort((a,b)=>a.d-b.d).slice(0,6);for(const e of nearby)neighbors.push(e.q);if(!(p.points||[]).some(n=>n.source==='line'))for(const q of entries)if(lineEligible(p,n.pose,q))neighbors.push(q);}
for(const q of neighbors){if(dist(q,n.pose)<1||q.x<0||q.y<0||q.x>p.map.w||q.y>p.map.h)continue;for(const reverse of revs){let e=connect(p,s,n.pose,q,reverse,mode);if(!e)continue;let g=n.g+e.cost,k=key(e.pose);if((best&&g+he(e.pose)>=best.g)||g>=(seen.get(k)??Infinity)-1e-6)continue;seen.set(k,g);heap.push({pose:e.pose,g,f:g+he(e.pose)*2.4,prev:n,edge:e.cmds});}}}
if(!best)throw Error(iterations>=2500?'探索上限に達しました。経由点を追加してください':'到達可能な経路が見つかりません');let chunks=[];for(let n=best;n;n=n.prev)chunks.push(n.edge);let cmds=chunks.reverse().flat(); // combine collinear commands, preserving line mode
let merged=[];for(const c of cmds){let prev=merged.at(-1);if(prev&&c.kind===prev.kind&&c.kind!=='spin'&&Math.sign(prev.value)===Math.sign(c.value)&&Math.abs(wrap(prev.to.t-c.to.t))<1e-6){merged[merged.length-1]=command(p,c.kind,prev.from,c.to,prev.value+c.value);}else merged.push(c);}return {pose:best.pose,cmds:merged,cost:best.g};}
// Optional experimental motions compete with the legacy planner. Each candidate
// must reach the exact endpoint and clear the entire swept footprint.
function motionRoute(p,s,goal,heading){
 const r=p.robot,radial=Math.max(...footprints(p,s,{x:0,y:0,t:0}).flat().map(v=>Math.hypot(v.x,v.y)));
 let best=null;
 for(const m of motionCandidates(r,s.pose,goal,heading)){
  if(performance.now()>deadline-5)break;const distance=m.segments.reduce((a,b)=>a+b.length,0);let factor=1,v=r.maxSpeed*r.drive/100;
  for(const seg of m.segments){const k=Math.abs(seg.angle)/seg.length;factor=Math.max(factor,1+k*r.track/2);if(k>1e-9)v=Math.min(v,Math.sqrt((r.motionLateralAccel??500)/k));}
  v=Math.min(v,r.maxSpeed*r.drive/100/factor);const accel=r.accel/factor,seconds=duration(distance,v,accel);
  if(best&&seconds>=best.cost)continue;
  const c={kind:'motion',motionId:m.entry.id,model:m.entry.model,params:m.params,segments:m.segments,from:{...s.pose},to:m.pose,value:distance,power:r.drive,distance,velocity:v,accel,seconds};
  const travel=distance+radial*m.segments.reduce((a,b)=>a+Math.abs(b.angle),0),n=Math.max(1,Math.ceil(travel/5));
  // Bound point motion between samples by maximum local curvature, not mean curvature.
  const maxK=Math.max(...m.segments.map(z=>Math.abs(z.angle)/z.length)),padding=distance/n*(1+radial*maxK)/2+.01;
  let ok=true;for(let i=0;i<=n;i++){if(i%16===0)checkBudget();if(!safe(p,s,motionPose(c,i/n),padding)){ok=false;break;}}
  if(ok)best={pose:m.pose,cmds:[c],cost:seconds};
 }
 return best;
}
// Compare real execution time and explicit stability penalties. Line credit is
// capped, so an unnecessarily long detour cannot win solely by tracing.
function routeScore(p,e){const cs=coalesceStraight(p,e.cmds),r=p.robot,seconds=cs.reduce((a,c)=>a+c.seconds,0),trace=cs.filter(c=>c.kind==='line').reduce((a,c)=>a+c.seconds,0),reverse=cs.filter(c=>c.kind==='tank'&&c.value<0).reduce((a,c)=>a+c.distance,0),turns=cs.filter(c=>c.kind==='spin').length;const lastTrace=cs.findLastIndex(c=>c.kind==='line'),tail=lastTrace<0?Infinity:cs.slice(lastTrace+1).reduce((a,c)=>a+(c.kind==='tank'?c.distance:1000),0),terminal=tail<=Math.max(45,r.lineSensorOffset+15)?0.8:0;return seconds-Math.min(r.lineDetourSeconds??2,trace*Math.max(0,1-r.lineWeight)+terminal)+Math.max(0,reverse-100)/1000*(r.motionReversePenalty??.6)+turns*(r.motionTurnPenalty??.08);}
// A finite, prioritized set of waypoint alternatives. This does not claim a
// globally shortest route. Every segment goes through the same swept collision check.
function shortDetour(p,s,goal,opts,incumbent){
 const start=s.pose,r=p.robot,dir=opts.direction||'auto',mode=opts.mode||'auto',heading=opts.heading??null,rev=dir==='forward'?[false]:dir==='backward'?[true]:[false,true];
 const radius=Math.max(...footprints(p,s,{x:0,y:0,t:0}).flat().map(v=>Math.hypot(v.x,v.y)))+r.margin+8,pts=[],priority=[];
 const add=(x,y)=>{if(x>radius/2&&x<p.map.w-radius/2&&y>radius/2&&y<p.map.h-radius/2&&dist(start,{x,y})>2&&dist(goal,{x,y})>2)pts.push({x,y});};
 // Escape translations along current orientation can permit an otherwise blocked turn.
 for(const base of [start,{...goal,t:heading??Math.atan2(goal.x-start.x,goal.y-start.y)}])for(const d of [10,20,35,50,75,100,150,200])for(const sign of [-1,1])add(base.x+Math.sin(base.t)*d*sign,base.y+Math.cos(base.t)*d*sign);
 // Sample departure/arrival fans before closest-point sorting: narrow escape angles otherwise vanish.
 for(const base of [start,{...goal,t:heading??Math.atan2(goal.x-start.x,goal.y-start.y)}])for(const d of [100,150,200,250,300])for(const angle of [0,15,-15,30,-30,45,-45,60,-60])for(const sign of [-1,1]){let t=base.t+rad(angle);let q={x:base.x+Math.sin(t)*d*sign,y:base.y+Math.cos(t)*d*sign};if(q.x>radius/2&&q.x<p.map.w-radius/2&&q.y>radius/2&&q.y<p.map.h-radius/2)priority.push(q);}
 for(const o of s.objects){let b=bounds(o.poly);for(const m of [radius,radius*.8,radius*1.25]){for(const x of [b.x0-m,b.x1+m])for(const y of [b.y0-m,b.y1+m])add(x,y);for(const x of [b.x0-m,b.x1+m])add(x,(b.y0+b.y1)/2);for(const y of [b.y0-m,b.y1+m])add((b.x0+b.x1)/2,y);}}
 const dx=goal.x-start.x,dy=goal.y-start.y,D=Math.hypot(dx,dy)||1;for(const f of [.2,.4,.5,.6,.8])for(const offset of [35,70,110,160,220,300])for(const sign of [-1,1])add(start.x+dx*f+dy/D*offset*sign,start.y+dy*f-dx/D*offset*sign);
 for(const n of (p.points||[]).filter(n=>n.source==='line'))add(n.x,n.y);
 const ranked=pts.sort((a,b)=>dist(start,a)+dist(a,goal)-dist(start,b)-dist(b,goal));const unique=[...new Map([...priority.slice(0,90),...ranked.slice(0,100),...priority.slice(90)].map(q=>[`${Math.round(q.x)},${Math.round(q.y)}`,q])).values()];
 let best=incumbent,score=best?routeScore(p,best):Infinity;
 try{for(const q of unique){if(performance.now()>deadline-5)break;const lb=(dist(start,q)+dist(q,goal))/(r.maxSpeed*Math.max(r.drive,r.line)/100)-(r.lineDetourSeconds??1.5);if(lb>score)continue;
 for(const a of rev){let e1=connect(p,s,start,q,a,mode);if(!e1)continue;for(const b of rev){let e2=connect(p,s,e1.pose,goal,b,mode,heading);if(!e2)continue;let e={pose:e2.pose,cmds:[...e1.cmds,...e2.cmds],cost:e1.cost+e2.cost};let v=routeScore(p,e);if(v<score-1e-6){best=e;score=v;}}}}}catch(e){if(!(e instanceof SearchTimeout))throw e;}
 return best;
}
export function search(p,s,goal,opts={}){
 const mode=opts.mode||'auto',dir=opts.direction||'auto',r=p.robot;
 if(mode==='graph'||mode==='curve'){if(!safe(p,s,s.pose))throw Error('開始位置が壁・物体と干渉しています');let e=mode==='graph'&&dir!=='backward'?graphRoute(p,s,goal,opts.heading??null,dir,true):mode==='curve'&&dir!=='backward'?motionRoute(p,s,goal,opts.heading??null):null;if(mode==='graph'&&!e&&dir!=='backward'){for(const d of [10,20,35,50,75,100,150]){let a=s.pose,q={x:a.x-Math.sin(a.t)*d,y:a.y-Math.cos(a.t)*d};if(dir==='forward')break;let back=connect(p,s,a,q,true,'tank');if(!back)continue;let f=graphRoute(p,{...s,pose:back.pose},goal,opts.heading??null,dir,true);if(f){e={pose:f.pose,cmds:[...back.cmds,...f.cmds],cost:back.cost+f.cost};break;}}}if(!e)throw Error(mode==='graph'?'利用可能なライン経由がありません':'有効な曲線関数で到達できません');return e;}
 if((r.routeStrategy??'legacy')==='legacy'&&!enabledMotions(r).length||mode==='line')return legacySearch(p,s,goal,opts);
 if(!safe(p,s,s.pose))throw Error('開始位置が壁・物体と干渉しています');
 const candidates=[],original=deadline;let failed;
 const bounded=(ms,fn)=>{try{deadline=Math.min(original,performance.now()+ms);let c=fn();if(c)candidates.push(c);}catch(e){if(!(e instanceof SearchTimeout))failed=e;}finally{deadline=original;}};
 const rev=dir==='forward'?[false]:dir==='backward'?[true]:[false,true];
 // Direct and optional curve candidates are independent of the line graph.
 const direct=rev.map(b=>connect(p,s,s.pose,goal,b,mode,opts.heading??null)).filter(Boolean);
 candidates.push(...direct);
 if(mode==='auto'&&dir!=='backward'&&enabledMotions(r).length)bounded(200,()=>motionRoute(p,s,goal,opts.heading??null));
 if(r.routeStrategy==='legacy')bounded(Math.max(1,original-performance.now()),()=>legacySearch(p,s,goal,opts));
 else {
  if(mode==='auto'&&p.lines.some(l=>l.enabled!==false))bounded(380,()=>graphRoute(p,s,goal,opts.heading??null,dir));
  const best=candidates.slice().sort((a,b)=>routeScore(p,a)-routeScore(p,b))[0];
  // For an aligned forward trace, still compare but skip irrelevant detours.
  const aligned=direct.some(e=>e.cmds.length===1&&e.cmds[0].kind==='line');
  if(!aligned)bounded(420,()=>shortDetour(p,s,goal,opts,best));
  if(!candidates.length)bounded(Math.max(1,original-performance.now()),()=>legacySearch(p,s,goal,opts));
 }
 if(!candidates.length)throw failed||new SearchTimeout();
 let chosen=candidates.sort((a,b)=>routeScore(p,a)-routeScore(p,b))[0];
 // Explicit preference for a forward trace after a long reverse, even if a
 // modest additional time is required; still honor collision and direction.
 if(performance.now()<deadline-30&&mode==='auto'&&dir==='auto'&&chosen.cmds.filter(c=>c.kind==='tank'&&c.value<0).reduce((v,c)=>v+c.distance,0)>=150){
  const preference=chooseDirect(p,s,s.pose,goal,opts.heading??null,[chosen,...direct],mode,dir);
  if(preference&&!preference.cmds.some(c=>c.kind==='tank'&&c.value<0&&c.distance>=150)&&preference.cmds.some(c=>c.kind==='line'))chosen=preference;
 }
 return chosen;
}

const center=o=>{let b=bounds(o.poly);return {x:(b.x0+b.x1)/2,y:(b.y0+b.y1)/2};};
function armAction(p,s,a){const arm=p.robot.arms.find(x=>x.id===a.arm);if(!arm)throw Error('アーム未登録');if(a.kind==='pick'&&s.held[a.arm])throw Error('アームはすでに物体を保持しています');if(a.kind==='place'&&!s.held[a.arm])throw Error('アームが物体を保持していません');let object=a.kind==='pick'?s.objects.find(o=>o.id===a.objectId&&o.pickable):s.held[a.arm];if(!object)throw Error('対象物がありません／取得済みです');if(object.arms?.length&&!object.arms.includes(a.arm))throw Error('この物体に対応していないアームです');const target=a.kind==='pick'?center(object):a.point;let best=null;const candidates=(a.heading!=null?[rad(a.heading)]:[s.pose.t,0,Math.PI/2,Math.PI,-Math.PI/2,Math.PI/4,-Math.PI/4,3*Math.PI/4,-3*Math.PI/4]).map(t=>{const q=world({x:0,y:0,t},{x:arm.x,y:arm.y}),goal={x:target.x-q.x,y:target.y-q.y};return {t,goal};}).filter(({t,goal})=>safe(p,s,{...goal,t})&&armClear(p,s,{...goal,t},arm,object.id)).sort((a,b)=>dist(s.pose,a.goal)-dist(s.pose,b.goal));for(const directOnly of [true,false]){for(const {t,goal} of candidates){try{let e;if(directOnly){if(['graph','curve'].includes(a.mode))continue;const dirs=a.direction==='forward'?[false]:a.direction==='backward'?[true]:[false,true];e=dirs.map(r=>connect(p,s,s.pose,goal,r,a.mode,t)).filter(Boolean).sort((a,b)=>a.cost-b.cost)[0];if(!e)continue;}else{if(best&&dist(s.pose,goal)/(p.robot.maxSpeed*Math.max(p.robot.drive,p.robot.line)/100)>=best.e.cost)continue;e=search(p,s,goal,{heading:t,mode:a.mode,direction:a.direction});}if(best&&e.cost>=best.e.cost)continue;const next={pose:e.pose,objects:s.objects.slice(),held:{...s.held}};let moved;if(a.kind==='pick'){next.objects=next.objects.filter(o=>o.id!==object.id);moved={...object,local:object.poly.map(v=>local(e.pose,v))};next.held[a.arm]=moved;}else{moved={...object,poly:object.local.map(v=>world(e.pose,v))};delete moved.local;delete next.held[a.arm];if(moved.poly.some(v=>v.x<0||v.y<0||v.x>p.map.w||v.y>p.map.h)||next.objects.some(o=>overlap(o.poly,moved.poly,p.robot.margin)))continue;next.objects.push(moved);}if(!safe(p,next,e.pose))continue;best={e,next,arm,moved};if(!directOnly)break;}catch(e){if(e instanceof SearchTimeout)throw e;}}if(best&&(!directOnly||!(p.points||[]).some(n=>n.source==='line')||a.mode==='tank'))break;}
if(!best)throw Error('指定アームで取得／配置できる停止姿勢がありません');let {e,next,moved}=best;return {state:next,cmds:[...e.cmds,{kind:a.kind,arm:a.arm,object:moved.id,from:e.pose,to:e.pose,seconds:arm.seconds,code:a.kind==='pick'?arm.grab:arm.release,configured:arm.calibrated}]};}
// Graph nodes and via points are pass-through geometry, not stop requests.
// Merge only continuous, same-heading, same-mode motion inside one action.
// Never merge across a turn, reversal, arm operation, or explicit action boundary.
export function coalesceStraight(p,commands){
 const out=[];
 for(const c of commands){
  const prev=out.at(-1);
  if(prev && (c.kind==='line'||c.kind==='tank') && prev.kind===c.kind &&
     Math.sign(prev.value)===Math.sign(c.value) && prev.power===c.power &&
     dist(prev.to,c.from)<1e-6 && Math.abs(wrap(prev.to.t-c.from.t))<1e-6 &&
     Math.abs(wrap(prev.from.t-c.to.t))<1e-6 &&
     Math.abs(dist(prev.from,c.to)-prev.distance-c.distance)<1e-6){
   out[out.length-1]=command(p,c.kind,prev.from,c.to,prev.value+c.value);
  }else out.push(c);
 }
 return out;
}
// Convert a distance trace to a sensor-triggered trace only at an intended, verified
// transverse line near the end of the trace. No event support on uncalibrated maps.
export function eventTrace(p,c){
 const r=p.robot;if(c.kind!=='line'||!r.eventStops||r.apiProfile==='percent'||p.graphReview||c.value<35)return null;
 const off=r.endSensorOffset??29,left=r.endSensorLeft??25,right=r.endSensorRight??25,width=r.lineWidth??20,lead=r.eventLead??25,brake=r.eventBrakeMm??0;
 if(![off,left,right,width,lead,brake].every(Number.isFinite)||width<=0||left<=width/2||right<=width/2||lead<2||brake<0)return null;
 const t=c.from.t,ux=Math.sin(t),uy=Math.cos(t),len=c.distance;
 const at=d=>({x:c.from.x+ux*d,y:c.from.y+uy*d,t});
 const transverse=p.lines.filter(l=>l.enabled!==false&&Math.abs((l.b.x-l.a.x)*ux+(l.b.y-l.a.y)*uy)<.35*dist(l.a,l.b));
 if(!transverse.length)return null;
 const flags=d=>{let a=at(d),sense=x=>{let q=world(a,{x,y:off});return transverse.some(l=>pointSeg(q,l.a,l.b)<=width/2);};return (sense(-left)?1:0)|(sense(right)?2:0);};
 // Find a rising edge in the last approach window, then reject any intervening
 // earlier trigger after the arming distance. The correction never extends travel.
 const window=Math.min(len,Math.max(35,width+Math.abs(off)+brake+5));
 let start=Math.max(1,len-window),hit=null,prev=flags(start-1);
 for(let d=start;d<=len-brake;d+=1){let f=flags(d);if(f&&!prev){let lo=d-1,hi=d;for(let j=0;j<12;j++){let m=(lo+hi)/2;if(flags(m))hi=m;else lo=m;}hit={d:hi,f:flags(hi)};}prev=f;}
 if(!hit)return null;
 // Both branches may begin a fraction of a millimetre apart; classify using
 // the nearby detection interval, but the actual stop is the first detection.
 let sides=hit.f;for(let d=hit.d;d<=Math.min(len,hit.d+width/2);d+=1)sides|=flags(d);
 const kind=sides===1?'tlineL':sides===2?'tlineR':'tline',mask=sides===3?3:sides;
 const gate=Math.max(0,Math.floor(hit.d-lead));
 for(let d=gate;d<hit.d-1;d+=.5)if(flags(d)&mask)return null;
 const stop=hit.d+brake;if(stop>len-.001||stop<=0)return null;
 const end=at(stop),cmd={...c,kind,to:end,value:gate,distance:stop,seconds:duration(stop,c.velocity,c.accel),event:{sides,detectedMm:hit.d,stopMm:stop,gateMm:gate}};
 const rest=len-stop;return [cmd,...(rest>.001?[command(p,'tank',end,c.to,rest)]:[])];
}
export function codeFor(p,c){const r=p.robot,legacy=r.apiProfile==='percent';const pwm=Math.max(1,Math.min(255,Math.round(c.power*2.55)));const f={tank:r.driveFn,spin:r.turnFn,line:r.lineFn,tline:r.tlineFn||'tline',tlineL:r.tlineLFn||'tlineL',tlineR:r.tlineRFn||'tlineR'};
 if(c.kind==='motion'){const m=(r.motions||[]).find(x=>x.id===c.motionId);if(!m||!m.enabled)throw Error('移動関数が削除・無効化されています');const vals={...c.params,pwm,brake:1};return `${m.name}(${MODELS[m.model].args.map(k=>round(vals[k])).join(', ')});`;}
 if(c.kind==='pick'||c.kind==='place')return c.code?.trim()||`// TODO: Arm ${c.arm} ${c.kind}`;
 const val=round(c.value);if(legacy)return `${f[c.kind]}(${val}, ${c.power});`;
 if(c.kind==='tank')return `${f.tank}(${val}, ${r.tankMinPower??100}, 1);`;
 if(c.kind==='spin')return `${f.spin}(${val}, ${pwm});`;
 if(c.kind==='line')return `${f.line}(${val}, ${Math.max(120,pwm)}, 1);`;
 const initial=Math.max(1,Math.min(pwm,Math.round(r.eventInitial??100)));return `${f[c.kind]}(${val}, ${pwm}, 1, ${initial});`;
}
// One automatic header per user action; graph vertices are not user actions.
// Sanitize all imported names to a single C++ comment line, including trailing
// backslashes (C/C++ line splicing happens before comment removal).
function commentName(value){return String(value??'').replace(/[\r\n\u2028\u2029\\]/g,' ').trim();}
export function renderCode(p,steps){
 return steps.map((step,i)=>{
  const a=p.actions[i],target=a.point||step.after.pose;
  const fixed=(p.points||[]).find(n=>n.id===a.pointId)|| (p.points||[]).find(n=>dist(n,target)<.01);
  const object=a.kind==='pick'?step.before.objects.find(o=>o.id===a.objectId):a.kind==='place'?step.before.held[a.arm]:null;
  const name=commentName(a.kind==='pick'?(object?.name||fixed?.name||'物体'):(fixed?.name||'指定座標'));
  const label=a.kind==='pick'?`取得 Arm ${a.arm}`:a.kind==='place'?`配置 Arm ${a.arm}`:'移動';
  const pos=step.after.pose;
  const fmt=n=>Math.round(n*10)/10;
  const at=`X=${fmt(pos.x)} Y=${fmt(pos.y)} mm`;
  const header=`// ${String(i+1).padStart(2,'0')} ${label} → ${name} (${at})`;
  return [header,...step.commands.map(c=>codeFor(p,c))].join('\n');
 }).join('\n\n');
}
export function plan(p,{onStep,actionTimeoutMs=1800}={}){validateMotions(p.robot.motions||[]);let s=initialState(p),commands=[],steps=[],error=null,issues=[];for(let i=0;i<p.actions.length;i++){const a=p.actions[i],before=s;deadline=performance.now()+actionTimeoutMs;try{let cmds=[];for(const via of a.via||[]){let e=search(p,s,via,{direction:a.direction,mode:'auto'});cmds.push(...e.cmds);s={...s,pose:e.pose};}if(a.kind==='move'){let e=search(p,s,a.point,{mode:a.mode,direction:a.direction,heading:a.heading==null?null:rad(a.heading)});cmds.push(...e.cmds);s={...s,pose:e.pose};}else{let e=armAction(p,s,a);cmds.push(...e.cmds);s=e.state;}cmds=coalesceStraight(p,cmds);if(a.stopMode!=='distance'&&a.mode!=='line')cmds=coalesceStraight(p,cmds.flatMap(c=>eventTrace(p,c)||[c]));const signature=JSON.stringify({commands:cmds,code:cmds.map(c=>codeFor(p,c))});if(a.locked&&a.signature!==signature)throw Error('固定区間の状態または経路が変化しました。固定解除が必要です');for(const c of cmds){c.step=i;if(c.kind==='motion'&&!(p.robot.motions||[]).find(m=>m.id===c.motionId)?.calibrated)issues.push(`動作 ${i+1}: 移動関数 ${(p.robot.motions||[]).find(m=>m.id===c.motionId)?.name||c.model} は実機未校正（試用）`);if((c.kind==='pick'||c.kind==='place')&&(!c.configured||!c.code?.trim()))issues.push(`動作 ${i+1}: アーム${c.arm}の実機コード・校正が未設定`);}commands.push(...cmds);steps.push({id:a.id,commands:cmds,before,after:s,signature});}catch(e){error={index:i,message:e.message};s=before;break;}finally{deadline=Infinity;}if(onStep)onStep({steps:steps.slice(),commands:commands.slice(),state:s,error:null,issues:issues.slice(),code:renderCode(p,steps),seconds:commands.reduce((v,c)=>v+c.seconds,0),complete:false});}
let code=renderCode(p,steps);if(error)code+=`\n// 動作 ${error.index+1} 以降は未生成`;
return {steps,commands,state:s,error,issues,code,seconds:commands.reduce((v,c)=>v+c.seconds,0),complete:!error&&!issues.length};}
export function playback(result,time){let s=result.steps[0]?.before; if(!s)return null;let elapsed=0;for(const step of result.steps){s=step.before;for(const c of step.commands){if(time<elapsed+c.seconds){let dt=Math.max(0,time-elapsed),u=dt/c.seconds;if(c.distance>0){let a=c.accel,v=Math.min(c.velocity,Math.sqrt(c.distance*a)),ramp=v/a;u=(dt<ramp?.5*a*dt*dt:dt>c.seconds-ramp?c.distance-.5*a*(c.seconds-dt)**2:v*(dt-ramp/2))/c.distance;}let pose=c.kind==='motion'?motionPose(c,u):{x:c.from.x+(c.to.x-c.from.x)*u,y:c.from.y+(c.to.y-c.from.y)*u,t:c.from.t+wrap(c.to.t-c.from.t)*u};return {...s,pose};}elapsed+=c.seconds;}s=step.after;}return s;}
