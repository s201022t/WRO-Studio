from control_probe import original,folder,snapshot,launch,Event
from packages import ROOT,read_package
from world import World
from math import pi
from time import perf_counter
from PIL import Image
from io import BytesIO
import sys


def season_world():
    r=read_package(ROOT/'local-data/season.wrobot')[0]
    f,assets,_=read_package(ROOT/'local-data/senior.wfield')
    image=Image.open(BytesIO(assets[f['mat']])).convert('L')
    def sample(x,y):
        return image.getpixel((int(x),1142-int(y)))/255 if 0<=x<2362 and 0<=y<1143 else 1
    return r,f,sample


def run(r,f,sample,body):
    src=('#include "motion.h"\nstruct MyProgram:ml::Program{void runMyProgram(){'+body+'}};').encode()
    digest,files=snapshot(folder,src)
    if any(files[k]!=v for k,v in original.items() if k!='program.h'):
        raise PermissionError
    w=World(r,f,sample)
    initial=w.scene.data.ncon
    begin=perf_counter()
    with launch(folder,digest,Event(),True,src) as p:
        while not w.tick(p):
            if w.seq in (5000,10000):
                d=w.scene.data
                print(w.seq,w.x,w.y,w.yaw,[(w.scene.model.geom(g).name,w.scene.model.geom(h).name) for g,h in d.contact.geom if w.scene.robot_mask[g] or w.scene.robot_mask[h]][:5])
    w.scene.sync_boxes(w)
    print('tick',w.seq,'pose',w.x,w.y,w.yaw,'contacts',w.collisions,'score',w.score(),
          'tool',w.boxes[33][:3],'wall_s',round(perf_counter()-begin,2))
    return w


if __name__=='__main__':
    r,f,sample=season_world()
    f['startPose']=[1058,140,0,0,0,pi]
    run(r,f,sample,'tank(490,5); stop(); tank(-60,5);')





