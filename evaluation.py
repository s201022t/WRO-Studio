from math import atan2,hypot,degrees,sin,cos
from time import perf_counter
from host import launch
from world import World


def assess(world,goal):
    targets=goal if isinstance(goal,list) else [goal]
    goal=targets[-1]
    expected={t['pushId'] for t in targets if t.get('pushId')}
    world.scene.sync_boxes(world)
    moved={o['id'] for o,b in zip(world.field['objects'],world.boxes)
           if hypot(b[0]-o['pose'][0],b[1]-o['pose'][1])>=5}
    x,y=goal['xy_mm']
    distance=hypot(world.x-x,world.y-y)
    target=goal['yaw_rad']
    delta=0 if target is None else world.yaw-target
    angle=abs(degrees(atan2(sin(delta),cos(delta))))
    if 'delivery' in goal:
        d=goal['delivery']
        obj=next(b for o,b in zip(world.field['objects'],world.boxes) if o['id']==d['id'])
        error=hypot(obj[0]-d['xy'][0],obj[1]-d['xy'][1])
        return error,angle,bool(d['id'] not in expected or expected!=world.touched or not expected<=moved
                                or world.touching or error>d['radius'] or angle>2)
    return distance,angle,bool(expected!=world.touched or not expected<=moved or distance>5 or angle>2)


def delivery_report(world,end):
    d=end['delivery']
    x,y=end['xy_mm']
    yaw=end['yaw_rad'] if end['yaw_rad'] is not None else world.yaw
    world.scene.sync_boxes(world)
    obj=next(b for o,b in zip(world.field['objects'],world.boxes) if o['id']==d['id'])
    return dict(objectYaw_rad=obj[2],chassisYaw_rad=world.yaw,id=d['id'],target_mm=d['xy'],object_mm=obj[:2],radius_mm=d['radius'],
                objectError_mm=hypot(obj[0]-d['xy'][0],obj[1]-d['xy'][1]),
                chassisTarget_mm=[x,y],chassisError_mm=hypot(world.x-x,world.y-y),
                targetOverlaps=world.scene.target_contacts(x,y,yaw))


def evaluate(folder,world,goal,inputs,stop):
    results=[]
    ranks={}
    end=goal[-1] if isinstance(goal,list) else goal
    for commands,digest,source in inputs:
        if stop.is_set(): raise InterruptedError('停止しました')
        begin=perf_counter()
        trial=World(world.robot,world.field,world.reflectance,world.meshes)
        trial.seed=world.seed
        trial.reset()
        try:
            with launch(folder,digest,stop,True,source) as p:
                while not trial.tick(p): pass
                if p.wait(timeout=1): raise RuntimeError('異常終了')
            mm,deg,failed=assess(trial,goal)
            seconds=trial.seq*trial.dt
            pc=perf_counter()-begin
            predicted=sum(c['seconds'] for c in commands)
            summary=f'走行 {seconds:.2f} 秒（予測差 {seconds-predicted:+.2f}）PC {pc:.2f} 秒・{mm:.1f} mm・{deg:.1f} 度・接触 {trial.collisions} 回'
            if 'delivery' in end:
                info=delivery_report(trial,end)
                score=trial.score()
                body_error=info['chassisError_mm']
                if commands[0].get('compensated'):
                    commands=[dict(c) for c in commands]
                    commands[0]['trialPath']=[row[1:3] for row in trial.samples[::80]]+[(trial.x,trial.y)]
                # コース共通で、車体が許容範囲内なら搬送物の誤差を先に比較。
                qualified=body_error<=5
                ranks[id(commands)]=(-(score or 0),0 if qualified else body_error,mm,seconds,body_error)
                points='' if score is None else f'暫定 {score} 点・'
                warning='・指定座標では干渉 '+','.join(info['targetOverlaps']) if info['targetOverlaps'] else ''
                if not qualified: warning='・車体は5 mm圏外'+warning
                name=commands[0].get('approach','')
                summary=name+' '+points+f'物体向き {degrees(info["objectYaw_rad"]):.1f}°・搬送差 {mm:.1f} mm・車体差 {body_error:.2f} mm'+warning+'\n    '+summary.replace(f'・{mm:.1f} mm','')
            results.append((failed,seconds,mm,commands,summary))
        except InterruptedError: raise
        except Exception as exc:
            results.append((True,float('inf'),float('inf'),commands,str(exc)[:100]))
    return sorted(results,key=lambda r:(r[0],ranks.get(id(r[3]),(0,r[1],r[2],0))))
