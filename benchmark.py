"""非表示の描画命令作成時間と60秒分の固定周期状態を測定する。"""
from studio import Studio,tk
from time import perf_counter,process_time
import numpy as np
from hashlib import sha256
import ctypes

root=tk.Tk()
root.withdraw()
s=Studio(root,restore=False)
s.canvas.winfo_width=lambda:1366
s.canvas.winfo_height=lambda:570
digests=[]
for view in (False,True):
    s.view.set(view)
    s.reset()
    w=s.world
    cpu=process_time()
    t=perf_counter()
    frames=[]
    ticks=[]
    fps=30 if view else 60
    for i in range(60000):
        start=perf_counter()
        w.step(.12,.15)
        ticks.append(perf_counter()-start)
        if i*fps//1000!=(i+1)*fps//1000:
            s.pose=s.state()
            s.trail.append(s.pose[:2])
            start=perf_counter()
            s.draw()
            root.update_idletasks()
            frames.append(perf_counter()-start)
    digest=sha256(np.asarray(w.samples).tobytes()).hexdigest()
    digests.append(digest)
    print('3D' if view else '2D',len(frames),'time',round(perf_counter()-t,3),'cpu_s',round(process_time()-cpu,3),
          'draw_ms',np.percentile(frames,[50,95])*1000,'step_us',np.percentile(ticks,[50,95])*1e6,digest[:12],flush=True)
root.destroy()
assert len(set(digests))==1
