from senior_probe import *
from route import candidates,generate
from evaluation import assess,evaluate
r,f,sample=season_world()
y=145
f['startPose']=[1035,y,0,0,0,pi]
targets=[dict(xy_mm=[568,y],pushId='s26_34',mode='straight',stop=True,yaw_rad=pi),
         dict(xy_mm=[628,y],mode='reverse',delivery=dict(id='s26_34',xy=[600,85],radius=60),stop=True,yaw_rad=pi)]
w=World(r,f,sample)
w.step(0,0)
assert not w.touched
begin=perf_counter()
plans=candidates(r,f,targets,Event(),sample)
from regression_routes import regression_trials
plans.extend(regression_trials(r,f,targets))
search_s=perf_counter()-begin
inputs=[]
for plan in plans:
    data=generate(plan).read_bytes()
    key,checked=snapshot(folder,data)
    if any(checked[k]!=v for k,v in original.items() if k!='program.h'): raise PermissionError
    inputs.append((plan,key,data))
ranked=evaluate(folder,w,targets,inputs,Event())
for result in ranked: print([cmd['value'] for cmd in result[3]],result[4],flush=True)
assert not ranked[0][0]
commands=ranked[0][3]
print('search',search_s,'estimate',sum(c['seconds'] for c in commands),flush=True)
src=generate(commands).read_bytes()
digest,files=snapshot(folder,src)
if any(files[k]!=v for k,v in original.items() if k!='program.h'): raise PermissionError
w.reset()
begin=perf_counter()
with launch(folder,digest,Event(),True,src) as p:
    while not w.tick(p): pass
    assert p.wait(1)==0
print('wall',perf_counter()-begin,'sim',w.seq*w.dt,'error',assess(w,targets),'contacts',w.touched,w.collisions,'score',w.score(),'tool',w.boxes[33][:3])
print('robot',w.x,w.y)
assert not assess(w,targets)[2] and w.touched=={'s26_34'} and w.score()>28

from math import hypot
error=hypot(w.x-targets[-1]['xy_mm'][0],w.y-targets[-1]['xy_mm'][1])
print('body error',error)
assert error<5 and w.score()==43

assert w.seq*w.dt<29.369 and assess(w,targets)[0]<52.6657
