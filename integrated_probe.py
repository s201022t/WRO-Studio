"""固定した制御版に対する生成・画面イベント・記録の結合試験。"""
from control_probe import original,snapshot,folder
from studio import Studio,tk,ROOT
from route import generate
from time import perf_counter
from packages import read_package,BytesIO

root=tk.Tk()
import sys
live='--live' in sys.argv
if not live: root.withdraw()
s=Studio(root,False)
if not live:
    s.canvas.winfo_width=lambda:900
    s.canvas.winfo_height=lambda:530
else:
    root.geometry('1280x800')
    frames=[]
    ready={}
    phases={}
    patches={}
    segments={}
    state=s.state
    def timed_state():
        pose=state()
        ready[pose[3]]=perf_counter()
        return pose
    s.state=timed_state
    draw=s.draw
    def timed_draw(*args):
        old=getattr(s.renderer,'band',None)
        before=perf_counter()
        draw(*args)
        if s.running and s.pose[3]>0:
            phases[s.pose[3]]=(before,perf_counter())
            if s.renderer:
                gpu,copy=s.draw_times
                segments[s.pose[3]]=(gpu-s.renderer.read_seconds,s.renderer.read_seconds,copy)
            if s.renderer: patches[s.pose[3]]=(old,s.renderer.band,s.renderer.patch)
            root.after_idle(lambda seq=s.pose[3]: frames.append((seq,perf_counter())))
    s.draw=timed_draw

def wait():
    t=perf_counter()
    while s.running:
        if live:
            root.after(100,root.quit)
            root.mainloop()
        else: root.update()
        if perf_counter()-t>65:
            s.stop.set()
            raise TimeoutError
        if not live: root.after(4)

try:
    import sys,json
    names=['examples/fork'] if '--portable' in sys.argv else ['examples/fork','local-data/delivery','local-data/senior','local-data/junior']
    if '--delivery' in sys.argv: names=['local-data/delivery']
    for name in names:
        s.load(ROOT/(name+'.wproject'))
        s.search_route()
        wait()
        assert s.commands,s.status.get()
        if name=='local-data/delivery':
            from evaluation import evaluate
            if '--portable' not in sys.argv:
                from regression_routes import regression_trials
                s.results.extend(regression_trials(s.world.robot,s.world.field,s.m['targets']))
            inputs=[]
            for commands in s.results:
                if '--timing' in sys.argv and not (commands[-1].get('percent')==10 and any(c['kind']=='tank' and c['value']==-105 for c in commands)): continue
                source=generate(commands).read_bytes()
                key,checked=snapshot(folder,source)
                if any(checked[k]!=v for k,v in original.items() if k!='program.h'): raise PermissionError
                inputs.append((commands,key,source))
            s.ranked=evaluate(folder,s.world,s.m['targets'],inputs,s.stop)
            for row in s.ranked: print(row[4],flush=True)
            s.results=[r[3] for r in s.ranked]
            s.choice.current(0)
            s.select_candidate()
            assert not s.ranked[0][0]
        data=generate(s.commands).read_bytes()
        digest,files=snapshot(folder,data)
        if any(files[k]!=v for k,v in original.items() if k!='program.h'): raise PermissionError
        s.trusted.add((s.m['id'],str(folder),digest))
        if live:
            root.update()
            frames.clear()
        s.generated_run()
        wait()
        print(name,s.status.get(),flush=True)
        if name=='local-data/delivery':
            if live:
                import numpy as np
                assert frames[-1][0]==s.world.seq
                print("final display to test return ms",1000*(perf_counter()-frames[-1][1]))
                intervals=np.diff([t for _,t in frames])
                # 物理状態の到着間隔は描画と重なる。後3列は当該状態の遅延内訳。
                if segments:
                    print('submit / GPU read / Tk transfer max ms',np.max(list(segments.values()),axis=0)*1000)
                print('seq / interval / producer interval / queue / draw / idle / submit / read / transfer (ms)')
                for i in np.where(intervals>1/60)[0][:15]:
                    prev=frames[i][0]
                    seq,end=frames[i+1]
                    begin,drawn=phases[seq]
                    print(seq,patches.get(seq),*(round(float(v)*1000,2) for v in
                        (intervals[i],ready[seq]-ready[prev],begin-ready[seq],drawn-begin,end-drawn,*segments.get(seq,()))))
                print('live FPS avg/p5',1/intervals.mean(),1/np.percentile(intervals,95),'slow %',100*np.mean(intervals>1/60),'worst ms',intervals.max()*1000,'slow frames',sum(intervals>1/60),flush=True)
            from math import hypot
            assert hypot(s.world.x-628,s.world.y-145)<5
        run,assets,_=read_package(BytesIO(s.record),'run')
        assert run['status']=='finished'
        if name in ('local-data/delivery','local-data/senior'):
            scores=json.loads(assets['conditions.json'])['provisionalScore']
            if name.endswith('delivery'):
                report=json.loads(assets['conditions.json'])['delivery']
                print(report,flush=True)
                assert report['chassisError_mm']<5
                assert report['objectError_mm']<52.6657 and s.world.seq<29369
                if '--timing' in sys.argv:
                    assert report['chassisTarget_mm']==[628,145] and report['target_mm']==[600,85]
                    assert report['chassisError_mm']<4.91935 and report['objectError_mm']<50.50739
                    assert s.world.seq<24155 and not s.world.touching
            assert scores['total']==(43 if name.endswith('delivery') else 28)
finally: root.destroy()
