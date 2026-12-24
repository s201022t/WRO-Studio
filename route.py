import json
import environment
from pathlib import Path
from uuid import uuid4
from host import ROOT
from winjob import child
from world import sensor_radius


def search(robot,field,targets,stop,sample=None,strategy=None,network=None):
    request = json.dumps(dict(robot=robot,field=field,targets=targets,strategy=strategy,network=network),allow_nan=False)
    node=environment.node()
    if not node: raise ValueError('経路検索には Node.js が必要です')
    with child([str(node),'route.mjs'],ROOT,stop,10) as p:
        data = p.communicate(request.encode())[0].decode()
        if p.returncode:
            raise ValueError(data.strip())
        commands=json.loads(data)
    from math import hypot,ceil
    x,y=field['startPose'][:2]
    for cmd in commands:
        dx,dy=cmd['x']-x,cmd['y']-y
        if cmd['kind']=='line':
            if len(robot['lineSensors'])!=4: raise ValueError('現行ラインAPIは4ch専用です')
            if sample is None: raise ValueError('ラインの反射率が必要です')
            distance=hypot(dx,dy)
            steps=ceil(distance/2)
            sensors=sorted(robot['lineSensors'],key=lambda a:a['channel'])
            for i in range(steps+1):
                if stop.is_set(): raise InterruptedError('停止しました')
                readings=[]
                for sensor in sensors:
                    u,v=sensor['pose'][:2]
                    u+=distance*i/steps
                    px,py=x+(dx*u-dy*v)/distance,y+(dy*u+dx*v)/distance
                    radius=sensor_radius(sensor)
                    readings.append(sum(sample(px+a,py+b) for a,b in
                        [(0,0),(radius,0),(-radius,0),(0,radius),(0,-radius)])/5)
                left,right=readings[1:3]
                if min(readings[0],readings[3])<.5 or left+right>1.72 or max(left,right)<.5:
                    raise ValueError('中央で連続追従できるラインを確認できません')
        x,y=cmd['x'],cmd['y']
    return commands


def contact_trials(robot,field,targets,stop,sample):
    """物体中心から搬送先への軸に対し進入・押し・離脱を変える。"""
    from math import hypot,atan2,cos,sin,pi
    from contacts import extent,box,radius
    if len(targets)!=2 or not all(t["stop"] for t in targets): return
    first,last=targets
    key=first.get('pushId')
    if not key or key!=last.get('delivery',{}).get('id') or last['mode']!='reverse': return
    item=next((o for o in field['objects'] if o['id']==key and o['dynamic']),None)
    if not item: return
    obj=box(item)
    x,y=obj[:2]
    gx,gy=last['delivery']['xy']
    length=hypot(gx-x,gy-y)
    if length<10: return
    heading=atan2(gy-y,gx-x)
    front,side=extent(robot)
    span=min(side,radius(obj,-sin(heading),cos(heading)))
    pool=[]
    for offset in (0,-.5,.5):
        for turn in (0,-1,1):
            angle=heading+turn*min(pi/12,span/length)
            u,v=cos(angle),sin(angle)
            gap=front+radius(obj,u,v)
            def pose(dist,lateral):
                return [x+dist*u-lateral*v,y+dist*v+lateral*u]
            via=pose(-gap-15,offset*span)
            for slip in (0,min(front*.3,length*.12)):
                end=pose(length+slip-gap,offset*span)
                retreat=pose(length+slip-gap-max(20,front*.35),(offset-turn)*span)
                trial=[dict(xy_mm=via,mode='auto',yaw_rad=angle,stop=True),
                       dict(first,xy_mm=end,yaw_rad=angle),
                       dict(xy_mm=retreat,mode='reverse',yaw_rad=None,stop=True),
                       dict(last,mode='auto')]
                if not all(0<=z<=lim for t in trial for z,lim in zip(t['xy_mm'],field['size_mm'])): continue
                points=[field['startPose'][:2],*(t['xy_mm'] for t in trial)]
                cost=sum(hypot(a[0]-b[0],a[1]-b[1]) for a,b in zip(points,points[1:]))
                cost+=hypot(x+length*u-gx,y+length*v-gy)
                pool.append((cost,trial))
                if first.get('arm'):
                    # 指定されたパルスと時間を変えず、動作時点のみ比較。
                    early=[dict(t) for t in trial]
                    early[0]['arm']=early[1].pop('arm')
                    pool.append((cost,early))
    count=0
    for _,trial in sorted(pool,key=lambda a:a[0])[:8]:
        if stop.is_set(): raise InterruptedError('停止しました')
        try: cmds=search(robot,field,trial,stop,sample)
        except (ValueError,TimeoutError): continue
        cmds[0].update(compensated=True,approach='接触位置の比較')
        yield cmds
        count+=1
        if count==3: break


def push_trials(robot,field,targets,stop,sample,base):
    # 直線で押して同じ軸を戻る場合に限り、試走用の指令距離を変える。
    # 実際の評価点は元の目標のまま。補償区間も障害物判定を通す。
    if len(targets)!=2 or len(base)!=2 or not all(t["stop"] for t in targets): return
    first,last=targets
    if (not first.get('pushId') or last.get('delivery',{}).get('id')!=first['pushId']
            or last['mode']!='reverse' or any(c['kind']!='tank' for c in base)): return
    forward,back=base[0]['value'],-base[1]['value']
    if forward<50 or back<15: return
    x,y=field['startPose'][:2]
    dx,dy=[(v-u)/forward for v,u in zip(first['xy_mm'],(x,y))]
    clearance=max(7,round(back*.1))
    for stroke in dict.fromkeys([forward,round(forward*1.05,-1),round(forward*1.12,-1),round(forward*1.25,-1)]):
        if stroke>940: continue
        trial=[dict(t,xy_mm=[x+dx*length,y+dy*length])
               for t,length in zip(targets,(stroke,stroke-clearance))]
        try:
            cmds=search(robot,field,trial,stop,sample)
        except (ValueError,TimeoutError):
            continue
        if len(cmds)==2 and all(c['kind']=='tank' for c in cmds):
            cmds[0]['compensated']=True
            yield cmds


MOTIONS={'tank':'直進・後進','spin':'旋回','curve':'円弧','shift':'S字移動','line':'ライン直進','arm':'アーム','pass':'連続直進'}


def restrict(plans,enabled):
    allowed=set(enabled)
    valid=[]
    missing=set()
    for plan in plans:
        used={c['kind'] for c in plan}
        if any(c.get('through') for c in plan): used.add('pass')
        if used<=allowed: valid.append(plan)
        else: missing.update(used-allowed)
    if not valid:
        raise ValueError('利用できる経路がありません。必要な動作 '+ '・'.join(MOTIONS[k] for k in sorted(missing)))
    return valid


def candidates(robot,field,targets,stop,sample=None,enabled=None):
    results={}
    errors=[]
    modes=['auto','straight','reverse']
    network=None
    if any(t['mode']=='auto' for t in targets):
        if robot['dataStatus']=='synthetic': modes.append('bend')
        if sample is not None:
            from line_network import topology
            network=topology(field,sample,stop)
            if network['lines']: modes.append('graph')
    for mode in modes:
        if mode!='auto' and not any(t['mode']=='auto' for t in targets):
            break
        variant=[dict(t,mode=mode) if t['mode']=='auto' and mode in ('straight','reverse') else t for t in targets]
        try:
            commands=search(robot,field,variant,stop,sample,mode,network if mode=='graph' else None)
        except (ValueError,TimeoutError) as e:
            errors.append(str(e))
            continue
        key=tuple((c['kind'],round(c['value'],6),c.get('second')) for c in commands)
        results[key]=commands
    if not results:
        trials=list(contact_trials(robot,field,targets,stop,sample))
        if trials: return restrict(trials,MOTIONS if enabled is None else enabled)
        raise ValueError(errors[0])
    original=sorted(results.values(),key=lambda cmds:sum(c['seconds'] for c in cmds))
    for trial in (*push_trials(robot,field,targets,stop,sample,original[0]),
                  *contact_trials(robot,field,targets,stop,sample)):
        key=tuple((c['kind'],round(c['value'],6),c.get('second'),c['seconds']) for c in trial)
        results.setdefault(key,trial)
    return restrict(original+list(results.values())[len(original):],MOTIONS if enabled is None else enabled)


def cpp(commands):
    lines = ['#pragma once','#include "motion.h"','struct MyProgram : ml::Program {',
             '    void runMyProgram() {']
    for c in commands:
        if c['kind']=='arm':
            channel,pulse,duration=c['value'],c['second'],round(c['seconds']*1000)
            if not (1<=channel<=4 and 1000<=pulse<=2000 and 40<=duration<=5000):
                raise ValueError('サーボ設定が範囲外です')
            lines.append("        arm(%d, %d, %d);"%(channel,pulse,duration))
            continue
        if c['kind'] in ('curve','shift'):
            lines.append("        %s(%.8f, %.8f, 5); stop();" % (c['kind'],c['value'],c['second']))
            continue
        if c['kind'] not in ('spin','tank','line'):
            raise ValueError('未確認の制御命令')
        percent=c.get('percent',5)
        if percent!=5 and (percent!=10 or c['kind']=='line'):
            raise ValueError('未確認の速度指令')
        policy='pass' if c.get('through') else 'stop'
        lines.append("        %s(%.8f, %d); %s();" % (c['kind'],c['value'],percent,policy))
    lines.extend(['    }','};',''])
    return '\n'.join(lines)


def generate(commands):
    source=cpp(commands)
    path = ROOT/'generated'/uuid4().hex/'program.h'
    path.parent.mkdir(parents=True)
    path.write_text(source,encoding='utf8')
    return path
