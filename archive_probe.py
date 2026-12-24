from host import ROOT,launch
from threading import Event
from test_world import demo,World
from packages import encode_package,save_new

path=next((ROOT/'references/test-robot/source').glob('WRO2027-main*.zip'))
trusted='01d3ff83cbd5eaef5a723aed7680ed6638eda2a6efe24f2b2e0364b1588950e9'
w=demo()
r=w.robot
r.update(id='archive-host',name='旧ZIP・合成試験60 mm')
r['lineSensors']=r['lineSensors'][1:3]
for i,s in enumerate(r['lineSensors']): s['channel']=i
for wheel in r['wheels']:
    wheel['diameter_mm'].update(value=60,evidence='参考ZIP config.h')
    wheel['counts_per_rev'].update(value=720,evidence='参考ZIP config.h')
    wheel['pose'][2]=30
w=World(r,w.field,w.reflectance)
with launch(path,trusted,Event(),True) as p:
    while not w.tick(p): pass
    assert p.wait(1)==0
print(w.seq,w.x,w.y)
out=ROOT/'local-data/archive.wrobot'
out.parent.mkdir(exist_ok=True)
if not out.exists(): save_new(out,encode_package(r,{}))
assert abs(w.x-350)<5
