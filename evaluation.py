from math import atan2,hypot,degrees,sin,cos
from host import launch
from world import World


def assess(world,goal):
    x,y=goal['xy_mm']
    distance=hypot(world.x-x,world.y-y)
    target=goal['yaw_rad']
    delta=0 if target is None else world.yaw-target
    angle=abs(degrees(atan2(sin(delta),cos(delta))))
    return distance,angle,bool(world.collisions or distance>5 or angle>2)


def evaluate(folder,world,goal,inputs,stop):
    results=[]
    for commands,digest,source in inputs:
        if stop.is_set(): raise InterruptedError('停止しました')
        trial=World(world.robot,world.field,world.reflectance,world.meshes)
        trial.seed=world.seed
        trial.reset()
        try:
            with launch(folder,digest,stop,True,source) as p:
                while not trial.tick(p): pass
                if p.wait(timeout=1): raise RuntimeError('異常終了')
            mm,deg,failed=assess(trial,goal)
            seconds=trial.seq*trial.dt
            summary=f'{seconds:.2f} 秒・{mm:.1f} mm・{deg:.1f} 度・接触 {trial.collisions} 回'
            results.append((failed,seconds,mm,commands,summary))
        except InterruptedError: raise
        except Exception as exc:
            results.append((True,float('inf'),float('inf'),commands,str(exc)[:100]))
    return sorted(results,key=lambda r:r[:3])
