from control_probe import folder,original,snapshot,Event,demo
from route import search,generate
from line_network import topology
from evaluation import evaluate
from math import pi

for kind,x,y,yaw in [('curve',450,450,pi/2),('shift',650,350,0),('line',450,250,0)]:
    sample=lambda x,y: .5 if abs(y-250)<=20 else 1
    w=demo(sample)
    stop=Event()
    goal=dict(xy_mm=[x,y],yaw_rad=yaw,mode='auto',stop=True)
    graph=topology(w.field,sample,stop) if kind=='line' else None
    cmds=search(w.robot,w.field,[goal],stop,sample,'graph' if graph else 'bend',graph)
    print([(c['kind'],c['value'],c.get('second')) for c in cmds],flush=True)
    assert cmds[0]['kind']==kind
    src=generate(cmds).read_bytes()
    digest,files=snapshot(folder,src)
    if any(files[k]!=v for k,v in original.items() if k!='program.h'):
        raise PermissionError
    result=evaluate(folder,w,goal,[(cmds,digest,src)],stop)[0]
    print(result[-1],flush=True)
    assert not result[0]
