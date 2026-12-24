export const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export const defaultProject=()=>({robot:{}});
export const initialState=p=>({pose:p.start});
export const rect=(w,h)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>({x:x*w/2,y:y*h/2}));
export function world({x,y,t},q) {
  const c=Math.cos(t),s=Math.sin(t);
  return {x:x+c*q.x+s*q.y,y:y-s*q.x+c*q.y};
}
function separate(a,b) {
  return a.some((v,i)=>{
    const w=a[(i+1)%a.length],project=q=>(w.x-v.x)*q.y-(w.y-v.y)*q.x;
    return Math.max(...a.map(project))<Math.min(...b.map(project));
  });
}
export function safe(p,state,pose) {
  const body=p.robot.body.map(q=>world(pose,{x:q.x+Math.sign(q.x)*5,y:q.y+Math.sign(q.y)*5}));
  return body.every(q=>q.x>=0&&q.y>=0&&q.x<=p.map.w&&q.y<=p.map.h)
    && p.objects.every(({poly})=>separate(body,poly)||separate(poly,body));
}
export function search(p,state,goal,{mode,heading,direction}) {
  let best=null;
  function tryPath(points,sign) {
    let pose=state.pose,cost=0;
    const cmds=[];
    function move(kind,value,to,length) {
      if(Math.abs(value)<1e-7) return true;
      const seconds=length/32;
      cost+=seconds;
      if(best && cost>=best.cost) return false;
      const n=Math.ceil(length/2);
      for(let i=1;i<=n;i++) {
        if(!safe(p,state,{x:pose.x+(to.x-pose.x)*i/n,y:pose.y+(to.y-pose.y)*i/n,
          t:pose.t+wrap(to.t-pose.t)*i/n})) return false;
      }
      cmds.push({kind,value,seconds,to});
      pose=to;
      return true;
    }
    function turn(t) {
      const a=wrap(t-pose.t);
      return move('spin',a*180/Math.PI,{...pose,t},Math.abs(a)*Math.hypot(p.robot.body[0].x,p.robot.body[0].y));
    }
    for(const {x,y} of points) {
      const u=x-pose.x,v=y-pose.y,d=Math.hypot(u,v);
      if(!d) continue;
      if(!turn(Math.atan2(u*sign,v*sign))) return;
      if(!move(mode==='graph'?'line':'tank',d*sign,{x,y,t:pose.t},d)) return;
    }
    if(heading!=null&&!turn(heading)) return;
    best={pose,cmds,cost};
  }
  if(!safe(p,state,{...goal,t:heading??state.pose.t}) && heading!=null) throw Error('目標位置が干渉しています');
  const signs=direction==='auto'?[1,-1]:[direction==='forward'?1:-1];
  for(const sign of mode==='graph'?[1]:signs) tryPath([goal],sign);
  if(!best && mode!=='graph') {
    const a=state.pose;
    for(let offset=100;offset<=800;offset+=100) {
      for(const k of [-offset,offset]) for(const sign of signs) {
        tryPath([{x:(a.x+goal.x)/2,y:(a.y+goal.y)/2+k},goal],sign);
        tryPath([{x:(a.x+goal.x)/2+k,y:(a.y+goal.y)/2},goal],sign);
      }
    }
  }
  if(!best) throw Error('通過可能な経路が見つかりません');
  return best;
}
