import json
import shutil
from pathlib import Path
from uuid import uuid4
from host import ROOT
from winjob import child


def search(robot,field,targets,stop,sample=None,strategy=None,network=None):
    request = json.dumps(dict(robot=robot,field=field,targets=targets,strategy=strategy,network=network),allow_nan=False)
    node=shutil.which('node') or Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe'
    if not Path(node).is_file(): raise ValueError('経路検索には Node.js が必要です')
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
                    radius=sensor['spot_mm']['value']/2
                    readings.append(sum(sample(px+a,py+b) for a,b in
                        [(0,0),(radius,0),(-radius,0),(0,radius),(0,-radius)])/5)
                left,right=readings[1:3]
                if min(readings[0],readings[3])<.5 or left+right>1.72 or max(left,right)<.5:
                    raise ValueError('中央で連続追従できるラインを確認できません')
        x,y=cmd['x'],cmd['y']
    return commands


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
    return sorted(results.values(),key=lambda cmds:sum(c['seconds'] for c in cmds))


def generate(commands):
    lines = ['#pragma once','#include "motion.h"','struct MyProgram : ml::Program {',
             '    void runMyProgram() {']
    for c in commands:
        if c['kind'] in ('curve','shift'):
            lines.append("        %s(%.8f, %.8f, 5); stop();" % (c['kind'],c['value'],c['second']))
            continue
        if c['kind'] not in ('spin','tank','line'):
            raise ValueError('未確認の制御命令')
        lines.append("        %s(%.8f, 5); stop();" % (c['kind'],c['value']))
    lines.extend(['    }','};',''])
    path = ROOT/'generated'/uuid4().hex/'program.h'
    path.parent.mkdir(parents=True)
    path.write_text('\n'.join(lines),encoding='utf8')
    return path
