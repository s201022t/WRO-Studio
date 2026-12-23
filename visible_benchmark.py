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


root=tk.Tk()
s=Studio(root,restore=False)
root.title('WRO Studio　描画性能試験')
results=[]
for view in (False,True):
    s.view.set(view)
    s.reset()
    root.update()
    start=last=perf_counter()
    cpu=process_time()
    frame=[]
    w=s.world
    while w.seq<60000:
        limit=min(60000,int((perf_counter()-start)*1000))
        while w.seq<limit: w.step(.12,.15)
        s.pose=s.state()
        s.trail.append(s.pose[:2])
        s.status.set('合成負荷試験 %.1f / 60 秒'%(w.seq/1000))
        s.draw()
        root.update()
        now=perf_counter()
        frame.append(1/(now-last))
        last=now
    digest=sha256(np.asarray(w.samples).tobytes()).hexdigest()
    results.append(digest)
    print('3D' if view else '2D','fps p5/50/95',np.percentile(frame,[5,50,95]),
          'frames',len(frame),'cpu',round(process_time()-cpu,2),'MiB',round(memory(),1),digest[:12],flush=True)
root.destroy()
assert results[0]==results[1]
