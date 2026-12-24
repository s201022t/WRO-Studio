from control_probe import *
from world import World
from packages import read_package,encode_package,replace_asset,save_new
from io import BytesIO


def pallet():
    w=demo()
    r,f=w.robot,w.field
    r.update(id='fork',name='合成フォーク',servos=r['servos'][:1],parts=r['parts'][:2])
    r['parts'][1]['pose'][:3]=[145,0,3]
    r['parts'][1]['shape']['size_mm']=[80,22,4]
    r['servos'][0]['anchor_mm']=[105,0,3]
    f.update(id='pallet',name='合成パレット搬送')
    o=f['objects'][0]
    o['pose'][:3]=[500,250,8]
    o['shape']['size_mm']=[36,54,16]
    o['mass_kg']['value']=.012
    o['colliders']=[dict(offset=[0,y,z],size=[36,width,height],sphere=False,angles=[0]*3,color='#ee9b45')
                    for y,z,width,height in [(0,5,54,6),(-23,-3,8,10),(23,-3,8,10)]]
    return r,f


if __name__=='__main__':
    r,f=pallet()
    w=World(r,f,lambda x,y:1)
    from route import search,generate
    from evaluation import assess
    targets=[dict(id='collect',xy_mm=[345,250],mode='straight',yaw_rad=0,stop=True,pushId='block',arm=[1,1430,550]),
             dict(id='carry',xy_mm=[445,250],mode='straight',yaw_rad=0,stop=True,arm=[1,1500,700]),
             dict(id='withdraw',xy_mm=[365,250],mode='reverse',yaw_rad=0,stop=True,
                  delivery=dict(id='block',xy=[600,250],radius=15))]
    commands=search(r,f,targets,Event())
    print(commands)
    src=generate(commands).read_bytes()
    digest,files=snapshot(folder,src)
    if any(files[k]!=v for k,v in original.items() if k!='program.h'): raise PermissionError
    with launch(folder,digest,Event(),True,src) as p:
        levels=[]
        while not w.tick(p):
            pos=w.scene.data.xpos[w.scene.body_ids[0]]*1000
            levels.append(pos.copy())
            if w.seq%1500==0: print(w.seq,round(w.x,1),pos.round(2))
        assert p.wait(1)==0
    print(w.seq,levels[-1],w.touched,w.touching)
    assert min(v[2] for v in levels[3900:6400])>10 and abs(levels[-1][0]-600)<15 and levels[-1][2]<9 and not w.touching

    assert not assess(w,targets)[2]
    m,a,_=read_package(ROOT/'examples/demo.wproject')
    m.update(id='fork-carry',name='合成フォーク搬送',targets=targets)
    del a[m.pop('calibration')['path']]
    m['assets']=[x for x in m['assets'] if x['path'] in a]
    for kind,obj in [('field',f),('robot',r)]:
        old=read_package(BytesIO(a[m[kind]['path']]))[1]
        m,a=replace_asset(m,a,kind,encode_package(obj,old))
    m,a=replace_asset(m,a,'source',src)
    path=ROOT/'examples/fork.wproject'
    data=encode_package(m,a)
    if not path.exists(): save_new(path,data)
    else: assert read_package(path)[0]['targets']==targets
