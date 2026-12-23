from control_probe import folder,original,snapshot,Event,demo
from route import candidates,generate
from evaluation import evaluate
from packages import ROOT,read_package

world=demo()
targets=read_package(ROOT/'examples/demo.wproject')[0]['targets']
stop=Event()
inputs=[]
for commands in candidates(world.robot,world.field,targets,stop):
    src=generate(commands).read_bytes()
    digest,files=snapshot(folder,src)
    if any(files[k]!=v for k,v in original.items() if k!='program.h'):
        raise PermissionError
    inputs.append((commands,digest,src))
ranking=evaluate(folder,world,targets[-1],inputs,stop)
for failed,seconds,error,commands,summary in ranking:
    print(len(commands),failed,summary)
assert not ranking[0][0] and world.seq==0
