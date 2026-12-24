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


def angled_release(robot,field,targets):
    """Seasonの3番アームで角ごてを水平に押し、後退で工具を離して再進入する試走。"""
    from math import pi,cos,sin,radians,sqrt
    first,last=targets
    tool=next((o for o in field['objects'] if o['id']==first['pushId']),None)
    if (field.get('profile')!='senior-2026' or robot['id']!='blb-season-2026'
        or len(robot['servos'])<3 or robot['servos'][2]['mode']!='continuous'
        or not tool or tool.get('role')!='rectangular' or not tool['dynamic']
        or any(t.get('arm') for t in targets)): return
    x,y,_,_,_,a=field['startPose']
    if (abs(a-pi)>.001 or abs(tool['pose'][5])>.001
        or abs(x-tool['pose'][0]-145.2)>1 or abs(y-tool['pose'][1]-69.2)>1
        or abs(last['xy_mm'][1]-y)>1 or not 400<=x-last['xy_mm'][0]<=415
        or last['yaw_rad'] is None or abs(last['yaw_rad']-a)>.001): return
    # 実際の到達・得点は必ず物理試走で評価。距離は空転を見込んだホスト試験値。
    entry=200
    stroke=round((x-first['xy_mm'][0])/10)*10-entry
    if not 260<=stroke<=280: return
    # 押しと最初の30 mm後退は低速のまま。離脱旋回以降だけ速度を変える。
    reentry=round(x-last['xy_mm'][0]-227)
    for trim,retreat,turn,extension,speed in (
            (3,105,17.8,.3,10),(3,106,17.6,1.5,10),
            (0,105,18,0,5),(0,106,18,0,5)):
        percent=5
        px,py,yaw=x,y,a
        cmds=[]
        for kind,value,extra in [('arm',3,(1000,.8)),('arm',3,(1500,.06)),
                ('spin',-8.5,None),('tank',entry,None),('spin',8.5,None),
                ('tank',stroke-trim,None),('tank',-30,None),('spin',-19,None),
                ('tank',-retreat,None),('spin',turn,None),('tank',reentry+extension,None)]:
            if kind=='arm':
                pulse,seconds=extra
            else:
                if kind=='spin':
                    yaw-=radians(value)
                    length=abs(radians(value))*robot['track_mm']['value']/2
                else:
                    length=abs(value)
                    px+=value*cos(yaw)
                    py+=value*sin(yaw)
                if kind=='spin' and value==-19: percent=speed
                seconds=max(.2,1.875*length/(12*percent),sqrt(5.774*length/2500),(60*length/30000)**(1/3))+.07
            cmd=dict(kind=kind,value=value,seconds=seconds,x=px,y=py)
            if kind=='arm': cmd['second']=pulse
            if percent!=5: cmd['percent']=percent
            cmds.append(cmd)
        cmds[0].update(compensated=True,approach='短縮・再進入' if trim else '斜め後退・再進入')
        yield cmds


def push_trials(robot,field,targets,stop,sample,base):
    # 直線で押して同じ軸を戻る場合に限り、試走用の指令距離を変える。
    # 実際の評価点は元の目標のまま。補償区間も障害物判定を通す。
    if len(targets)!=2 or len(base)!=2: return
    first,last=targets
    if (not first.get('pushId') or last.get('delivery',{}).get('id')!=first['pushId']
            or last['mode']!='reverse' or any(c['kind']!='tank' for c in base)): return
    forward,back=base[0]['value'],-base[1]['value']
    if forward<50 or back<15: return
    x,y=field['startPose'][:2]
    dx,dy=[(v-u)/forward for v,u in zip(first['xy_mm'],(x,y))]
    yield from angled_release(robot,field,targets)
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


def candidates(robot,field,targets,stop,sample=None):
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
    if not results: raise ValueError(errors[0])
    original=sorted(results.values(),key=lambda cmds:sum(c['seconds'] for c in cmds))
    return original+list(push_trials(robot,field,targets,stop,sample,original[0]))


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
        lines.append("        %s(%.8f, %d); stop();" % (c['kind'],c['value'],percent))
    lines.extend(['    }','};',''])
    return '\n'.join(lines)


def generate(commands):
    source=cpp(commands)
    path = ROOT/'generated'/uuid4().hex/'program.h'
    path.parent.mkdir(parents=True)
    path.write_text(source,encoding='utf8')
    return path
