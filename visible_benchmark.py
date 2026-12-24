"""実画面の描画完了間隔。合成入力を独立した2走行で比較する。"""
import ctypes
from time import perf_counter,process_time
from hashlib import sha256
from studio import Studio,tk,np

class Memory(ctypes.Structure):
    _fields_=[('cb',ctypes.c_uint32),('faults',ctypes.c_uint32),('peak',ctypes.c_size_t),
              ('rss',ctypes.c_size_t),('others',ctypes.c_size_t*6)]


def memory():
    m=Memory()
    m.cb=ctypes.sizeof(m)
    if not ctypes.windll.psapi.GetProcessMemoryInfo(ctypes.c_void_p(-1),ctypes.byref(m),m.cb):
        raise ctypes.WinError()
    return m.rss/1024**2


import sys
from packages import ROOT
season='--senior' in sys.argv
seconds=10 if '--short' in sys.argv else 60
root=tk.Tk()
s=Studio(root,restore=False)
if season:
    s.load(ROOT/'local-data/senior.wproject')
    print('renderer',s.renderer.ctx.info['GL_RENDERER'] if s.renderer else s.render_error,flush=True)
root.title('WRO Studio　描画性能試験')
results=[]
for view in (False,True):
    s.view.set(view)
    s.reset()
    s.running=True
    root.update()
    start=last=perf_counter()
    cpu=process_time()
    frame=[]
    physics=0
    phases=[]
    w=s.world
    while w.seq<(seconds*1000):
        limit=min((seconds*1000),int((perf_counter()-start)*1000))
        before=perf_counter()
        while w.seq<limit: w.step(.12,.15)
        stepped=perf_counter()
        physics+=stepped-before
        s.pose=s.state()
        s.trail.append(s.pose[:2])
        s.status.set('描画試験 %.1f 秒'%(w.seq/1000))
        s.draw()
        drawn=perf_counter()
        root.update()
        now=perf_counter()
        phases.append([(stepped-before)*1000,(drawn-stepped)*1000,(now-drawn)*1000])
        frame.append(1/(now-last))
        last=now
    print("p95 ms physics/draw/tk",np.percentile(phases,95,axis=0),"slow %",round(100*np.mean(np.array(frame)<60),2),"worst ms",round(1000/min(frame),2))
    s.running=False
    digest=sha256(np.asarray(w.samples).tobytes()).hexdigest()
    results.append(digest)
    print('3D' if view else '2D','fps p5/50/95',np.percentile(frame,[5,50,95]),
          'frames',len(frame),'avg',round(len(frame)/(last-start),2),'physics_us',round(physics*1e6/w.seq,2),'cpu',round(process_time()-cpu,2),'MiB',round(memory(),1),digest[:12],flush=True)
root.destroy()
assert results[0]==results[1]
