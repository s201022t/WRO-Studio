import environment
from probe import ROOT, demo, launch, Event
from host import snapshot
from route import search,generate
from packages import read_package


w=demo()
folder=environment.motion()
trusted,original=snapshot(folder)
if trusted!='42cce79e807c8b3f521d9f047c6b5be9c0af5eec2eb9bc87d8a23ae676048ea4':
    raise PermissionError
commands=search(w.robot,w.field,read_package(ROOT/'examples/demo.wproject')[0]['targets'],Event())
source=generate(commands).read_bytes()
digest,files=snapshot(folder,source)
if any(files[k]!=v for k,v in original.items() if k!='program.h'):
    raise PermissionError
try:
    with launch(folder,digest,Event(),True,source) as p:
        while not w.tick(p):
            pass
finally:
    print(w.seq,w.x,w.y,w.yaw,w.history[-1])


