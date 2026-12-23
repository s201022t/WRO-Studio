// V7の姿勢は+Y前方、右旋回正。円弧上の車体角の移動を含めて2mm以下で検査。
export function bend(p,state,goal,heading,safe,wrap) {
  const a=state.pose,dx=goal.x-a.x,dy=goal.y-a.y;
  const forward=dx*Math.sin(a.t)+dy*Math.cos(a.t);
  const right=dx*Math.cos(a.t)-dy*Math.sin(a.t);
  if(forward<1 || Math.abs(right)<1) return null;
  const single=2*Math.atan2(right,forward);
  const shift=heading!=null && Math.abs(wrap(heading-a.t))<1e-6;
  if(!shift && heading!=null && Math.abs(wrap(a.t+single-heading))>1e-6) return null;
  const radius=(forward*forward+right*right)/((shift?4:2)*Math.abs(right));
  if(radius<p.robot.track || radius>5000 || radius*Math.abs(single)>5000 ||
     Math.abs(single)>Math.PI/2+1e-6) return null;
  const reach=Math.max(...p.robot.body.map(q=>Math.hypot(q.x,q.y)));
  const samples=[],n=Math.ceil(Math.abs(single)*(radius+reach)/2);
  let base=a;
  for(const angle of shift?[single,-single]:[single]) {
    const r=radius*Math.sign(angle);
    let pose;
    for(let i=1;i<=n;i++) {
      const t=base.t+angle*i/n;
      pose={x:base.x+r*(Math.cos(base.t)-Math.cos(t)),y:base.y+r*(Math.sin(t)-Math.sin(base.t)),t};
      if(!safe(p,state,pose,1.01)) return null;
      if(i===n || i%8===0) samples.push([pose.x,pose.y]);
    }
    base=pose;
  }
  const value=shift?forward:radius, second=shift?right:single*180/Math.PI;
  return {pose:base,cmds:[{kind:shift?'shift':'curve',value,second,samples,to:base,
    seconds:radius*Math.abs(single)*(shift?2:1)/60+.1}]};
}
