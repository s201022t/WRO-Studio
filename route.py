import json
import environment
from pathlib import Path
from uuid import uuid4
from host import ROOT
from winjob import child
from world import sensor_radius


def search(robot,field,targets,stop,sample=None,strategy=None,network=None):
    commands=_solve(dict(robot=robot,field=field,targets=targets,strategy=strategy,network=network),stop)
    return _validate(commands,robot,field,stop,sample)


def _solve(payload,stop):
    request = json.dumps(payload,allow_nan=False)
    node=environment.node()
    if not node: raise ValueError('経路検索には Node.js が必要です')
    with child([str(node),'route.mjs'],ROOT,stop,10) as p:
        data = p.communicate(request.encode())[0].decode()
        if p.returncode:
            raise ValueError(data.strip())
        return json.loads(data)


def _validate(commands,robot,field,stop,sample,split_lines=False):
    from math import hypot,ceil
    x,y=field['startPose'][:2]
    validated=[]
    for cmd in commands:
        dx,dy=cmd['x']-x,cmd['y']-y
        if cmd['kind']!='line':
            validated.append(cmd)
        else:
            if len(robot['lineSensors'])!=4: raise ValueError('現行ラインAPIは4ch専用です')
            if sample is None: raise ValueError('ラインの反射率が必要です')
            distance=hypot(dx,dy)
            if distance<=0: raise ValueError('ライン長が不正です')
            steps=ceil(distance/2)
            sensors=sorted(robot['lineSensors'],key=lambda a:a['channel'])
            valid=[]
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
                valid.append(min(readings[0],readings[3])>=.5 and left+right<=1.72 and max(left,right)>=.5)
            if all(valid):
                validated.append(cmd)
            elif not split_lines or any(c.get('through') for c in commands):
                raise ValueError('中央で連続追従できるラインを確認できません')
            else:
                # 交差点などの不適合区間だけ、同一の衝突検査済み軌跡をtankで通過する。
                # line判定を緩めない。明示的なline指定と連続動作の意味も変更しない。
                spans=[]
                for i in range(steps):
                    trace=valid[i] and valid[i+1]
                    if spans and spans[-1][2]==trace: spans[-1]=(spans[-1][0],i+1,trace)
                    else: spans.append((i,i+1,trace))
                merged=[]
                for a,b,trace in spans:
                    trace=trace and (b-a)*distance/steps>=35
                    if merged and merged[-1][2]==trace: merged[-1]=(merged[-1][0],b,trace)
                    else: merged.append((a,b,trace))
                for a,b,trace in merged:
                    fraction=(b-a)/steps
                    validated.append(dict(cmd,kind='line' if trace else 'tank',
                        value=cmd['value']*fraction,seconds=cmd['seconds']*fraction+.07,
                        x=x+dx*b/steps,y=y+dy*b/steps))
        x,y=cmd['x'],cmd['y']
    if sum(2 if c['kind']=='shift' else 1 for c in validated)>32:
        raise ValueError('動作数が32件を超えます。目標を分割してください')
    return validated


def carry_trials(robot,field,targets,stop,sample):
    """指定された把持・搬送・解放順を保ち、接触深さと進入軸を比較する。"""
    from math import hypot,atan2,cos,sin
    from contacts import extent,box,radius
    if len(targets)<2: return
    end=targets[-1]
    delivery=end.get('delivery')
    if not delivery or end['mode'] not in ('auto','reverse'): return
    indices=[i for i,t in enumerate(targets[:-1]) if t.get('pushId')]
    if len(indices)!=1: return
    i=indices[0]
    if targets[i]['pushId']!=delivery['id']: return
    obj=next((o for o in field['objects'] if o['id']==delivery['id'] and o['dynamic']),None)
    if not obj or not all(t['stop'] and t['mode']=='straight' for t in targets[i:-1]): return
    start=targets[i-1]['xy_mm'] if i else field['startPose'][:2]
    a,b=start
    x,y=targets[i]['xy_mm']
    length=hypot(x-a,y-b)
    if length<15: return
    u,v=(x-a)/length,(y-b)/length
    front,side=extent(robot)
    body=box(obj)
    lateral=(body[1]-b)*u-(body[0]-a)*v
    width=radius(body,-v,u)
    if abs(lateral)>side+width: return
    travel=hypot(delivery['xy'][0]-body[0],delivery['xy'][1]-body[1])
    depth=min(delivery['radius']*.4,travel*.1,length*.1,front*.15)
    if depth<1: return
    # 壁沿いでは中心押しが成立しないため、元の進入線を基準にずらす。
    shift=min(width*.45,length*.08)
    sign=1 if lateral>=0 else -1
    offsets=[(depth,0),(-depth,0),(0,sign*shift),(0,-sign*shift)]
    for change,offset in offsets:
        if stop.is_set(): raise InterruptedError('停止しました')
        trial=[dict(t) for t in targets]
        if offset:
            d=min(length*.5,front+width)
            via=[a+d*u-v*offset,b+d*v+u*offset]
            trial.insert(i,dict(xy_mm=via,mode='straight',yaw_rad=atan2(v,u),stop=True,pushId=delivery['id']))
            trial[i+1].pop('pushId')
        else:
            # 取得後の運搬距離を変え、最終車体目標と解放指令は保持する。
            ex,ey=trial[-2]['xy_mm']
            px,py=trial[-3]['xy_mm'] if len(trial)>2 else start
            dist=hypot(ex-px,ey-py)
            if dist<=abs(change)+5: continue
            trial[-2]['xy_mm']=[ex+(ex-px)*change/dist,ey+(ey-py)*change/dist]
        try: commands=search(robot,field,trial,stop,sample)
        except (ValueError,TimeoutError): continue
        commands[0].update(compensated=True,approach=f'進入ずれ {offset:+.1f} mm・押し補正 {change:+.1f} mm')
        yield commands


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


MOTIONS={'tank':'直進・後進','spin':'旋回','curve':'円弧','shift':'S字移動','line':'ライン直進','arm':'アーム','pass':'連続移動'}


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


def _profile(plan,track,percent):
    """外輪の五次軌道から算出。連結の伸縮・制御偏差・電圧制約は未校正。"""
    from math import atan2,radians,sqrt,pi
    result=[]
    for command in plan:
        c=command.copy()
        kind,value=c['kind'],c['value']
        speed=5 if kind=='line' else percent
        count=1
        degrees=0
        length=abs(value)
        if kind=='spin':
            length=0
            degrees=abs(value)
        elif kind=='curve':
            degrees=abs(c['second'])
            length=value*radians(degrees)
        elif kind=='shift':
            lateral=abs(c['second'])
            angle=2*atan2(lateral,value)
            degrees=angle*180/pi
            length=angle*(value*value+lateral*lateral)/(4*lateral)
            count=2
        outer=length+track*radians(degrees)/2
        seconds=max(.2,1.875*outer/(12*speed),sqrt(5.774*outer/2500),
                    (60*outer/30000)**(1/3),1.875*degrees/900)
        if seconds>30: return None
        c['seconds']=count*seconds+(0 if c.get('through') else .07)
        if speed!=5: c['percent']=speed
        result.append(c)
    return result


def candidates(robot,field,targets,stop,sample=None,enabled=None):
    results={}
    errors=[]
    modes=['auto','straight','reverse']
    network=None
    if any(t['mode']=='auto' for t in targets):
        modes.append('bend')
        if sample is not None:
            from line_network import topology,known_network
            network=known_network(field) or topology(field,sample,stop)
            if network['lines'] and (enabled is None or 'line' in enabled): modes.insert(0,'graph')
    variants=[]
    for mode in modes:
        if mode!='auto' and not any(t['mode']=='auto' for t in targets):
            break
        variant=[dict(t,mode=mode) if t['mode']=='auto' and mode in ('straight','reverse') else t for t in targets]
        variants.append(dict(targets=variant,strategy=mode,network=network if mode in ('graph','auto') else None))
    # 通常は一度の起動で比較。遅い戦略があっても他の候補を失わない。
    try:
        rows=_solve(dict(robot=robot,field=field,variants=variants),stop)
    except TimeoutError:
        raise ValueError('経路検索が時間上限に達しました。目標を分割してください') from None
    for variant,row in zip(variants,rows,strict=True):
        if stop.is_set(): raise InterruptedError('停止しました')
        try:
            if 'error' in row: raise ValueError(row['error'])
            commands=_validate(row['commands'],robot,field,stop,sample,
                               split_lines=variant['strategy'] in ('auto','graph') and all(t['mode']=='auto' for t in targets))
        except (ValueError,TimeoutError) as e:
            errors.append(str(e))
            continue
        key=tuple((c['kind'],round(c['value'],6),c.get('second')) for c in commands)
        results[key]=commands
    if not results:
        trials=list(contact_trials(robot,field,targets,stop,sample))+list(carry_trials(robot,field,targets,stop,sample))
        if trials: return restrict(trials,MOTIONS if enabled is None else enabled)
        raise ValueError(errors[0])
    if not any(t.get('arm') or t.get('pushId') or t.get('delivery') for t in targets):
        profiles=[]
        for plan in results.values():
            for speed in (5,10):
                if speed==10 and all(c['kind']=='line' for c in plan): continue
                variant=_profile(plan,max(170,robot['track_mm']['value']),speed)
                if variant: profiles.append(variant)
        if not profiles: raise ValueError('1動作の予測時間が30秒を超えます。目標を分割してください')
        # V7同様、最大2.5秒の範囲でライン追従を使う候補を優先。予測値は変更しない。
        profiles.sort(key=lambda plan:sum(c['seconds'] for c in plan)-min(2.5,.3*sum(c['seconds'] for c in plan if c['kind']=='line')))
        profiles=restrict(profiles,MOTIONS if enabled is None else enabled)
        # ライン固定点を選んだ場合は、成立したライン候補を最初に提示する。
        if any(t.get('pointId','').startswith('line-graph-') for t in targets):
            profiles.sort(key=lambda plan:not any(c['kind']=='line' for c in plan))
        return profiles
    original=sorted(results.values(),key=lambda cmds:sum(c['seconds'] for c in cmds))
    for trial in (*push_trials(robot,field,targets,stop,sample,original[0]),
                  *contact_trials(robot,field,targets,stop,sample),
                  *carry_trials(robot,field,targets,stop,sample)):
        key=tuple((c['kind'],round(c['value'],6),c.get('second'),c['seconds']) for c in trial)
        results.setdefault(key,trial)
    return restrict(original+list(results.values())[len(original):],MOTIONS if enabled is None else enabled)


def cpp(commands):
    lines = ['#pragma once','#include "motion.h"','struct MyProgram : ml::Program {',
             '    void runMyProgram() {']
    for i,c in enumerate(commands):
        if c.get('through'):
            pair=commands[i:i+2]
            if (len(pair)!=2 or any(q['kind'] not in ('tank','curve','shift','line') or q['value']<=0 for q in pair)
                    or (c['kind']=='line' and pair[1]['kind']!='line')):
                raise ValueError('連続移動の接続が不正です')
        if c['kind']=='arm':
            channel,pulse,duration=c['value'],c['second'],round(c['seconds']*1000)
            if not (1<=channel<=4 and 1000<=pulse<=2000 and 40<=duration<=5000):
                raise ValueError('サーボ設定が範囲外です')
            lines.append("        arm(%d, %d, %d);"%(channel,pulse,duration))
            continue
        if c['kind'] not in ('spin','tank','line','curve','shift'):
            raise ValueError('未確認の制御命令')
        percent=c.get('percent',5)
        if percent!=5 and (percent!=10 or c['kind']=='line'):
            raise ValueError('未確認の速度指令')
        policy='pass' if c.get('through') else 'stop'
        args="%.8f"%c['value']
        if c['kind'] in ('curve','shift'): args+=", %.8f"%c['second']
        lines.append(f"        {c['kind']}({args}, {percent}); {policy}();")
    lines.extend(['    }','};',''])
    return '\n'.join(lines)


def generate(commands):
    source=cpp(commands)
    path = ROOT/'generated'/uuid4().hex/'program.h'
    path.parent.mkdir(parents=True)
    path.write_text(source,encoding='utf8')
    return path
