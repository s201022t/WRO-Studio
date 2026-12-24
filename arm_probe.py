import environment
from host import snapshot,launch,ROOT
from threading import Event
from test_world import demo

folder=environment.motion()
trusted,original=snapshot(folder)
if trusted!='42cce79e807c8b3f521d9f047c6b5be9c0af5eec2eb9bc87d8a23ae676048ea4':
    raise PermissionError
source=b'''#include "motion.h"
struct MyProgram: ml::Program {
    void runMyProgram() {
        for(int i=1;i<=4;++i) arm(i,i%2?2000:1000,900);
    }
};'''
digest,files=snapshot(folder,source)
if any(files[k]!=v for k,v in original.items() if k!='program.h'):
    raise PermissionError
w=demo()
with launch(folder,digest,Event(),True,source) as p:
    while not w.tick(p):
        pass
print(w.seq,w.scene.data.qpos[3:7])
for i,v in enumerate(w.scene.data.qpos[3:7]):
    assert abs(v-(-1)**i*1.57)<.01
