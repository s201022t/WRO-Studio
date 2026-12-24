"""合成フォーク上の荷物を摩擦だけで運び、C++指令で荷下ろしする。"""
from control_probe import *
from world import World
w=demo()
o=w.field['objects'][0]
o['shape']['size_mm']=[15,12,14]
o['mass_kg']['value']=.005
w.robot['parts'][1]['pose'][0]+=70
w.robot['servos'][0]['anchor_mm'][0]+=70
w=World(w.robot,w.field,w.reflectance)
d=w.scene.data
d.qpos[7:10]=[.405,.1975,.075]
src=b'#include "motion.h"\nstruct MyProgram:ml::Program{void runMyProgram(){tank(100,5); stop(); arm(1,1000,1700);}};'
digest,files=snapshot(folder,src)
if any(files[k]!=v for k,v in original.items() if k!='program.h'): raise PermissionError
with launch(folder,digest,Event(),True,src) as p:
    heights=[]
    while not w.tick(p):
        heights.append(d.qpos[9])
        if w.seq==3000: print('held',d.qpos[7:10])
    assert p.wait(1)==0
print('release',w.seq,w.x,d.qpos[7:10],max(heights))
assert min(heights[:3000])>.07 and max(heights)>.085 and d.qpos[7]>.45 and d.qpos[9]<.008
