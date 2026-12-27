"""実ウィンドウのTkイベント回帰。信頼範囲はcontrol_probeと同じ。"""
from studio import Studio,tk,ttk,ROOT
from route import generate
from time import perf_counter
from math import hypot
from tempfile import TemporaryDirectory
from pathlib import Path

def children(widget):
    for child in widget.winfo_children():
        yield child
        yield from children(child)

def click(text):
    button=next(w for w in children(root) if isinstance(w,(ttk.Button,ttk.Checkbutton,ttk.Radiobutton))
                and w.winfo_ismapped() and str(w.cget('text'))==text)
    button.invoke()
    root.update()

def wait(timeout=65):
    start=perf_counter()
    while s.running:
        root.after(30,root.quit)
        root.mainloop()
        if perf_counter()-start>timeout:
            s.stop.set()
            raise TimeoutError(s.status.get())
    root.update()

def check(name,points,start=None):
    from control_probe import original,snapshot,folder
    click('フィールド')
    if name=='合成フォーク搬送': s.open_season(ROOT/'examples/fork.wproject')
    elif name=='工具搬送例': s.open_season(ROOT/'local-data/delivery.wproject')
    else: click(name)
    if start:
        click('配置をシャッフル')
        click('配置を直接編集')
        a,b=s.project_point(*s.world.field['startPose'][:2])
        x,y=s.project_point(*start[:2])
        s.canvas.event_generate('<Button-1>',x=round(a),y=round(b))
        s.canvas.event_generate('<B1-Motion>',x=round(x),y=round(y))
        s.canvas.event_generate('<ButtonRelease-1>',x=round(x),y=round(y))
        root.update()
        from unittest.mock import patch
        with patch('studio.simpledialog.askfloat',return_value=start[2]):
            s.canvas.event_generate('<Button-3>',x=round(x),y=round(y))
        root.update()
        pose=s.world.field['startPose']
        assert hypot(pose[0]-start[0],pose[1]-start[1])<3 and abs(pose[5]-3.14159265)<.001,pose
        print('開始姿勢',pose,'seed',s.m['seed'],flush=True)
    click('経路')
    if points:
        while s.m['targets']: click('最後の点を削除')
        assert s.edit.get()
        from dots import apply_points
        apply_points(s,[dict(id='via',name='経由',source='manual',x=points[0][0],y=points[0][1])])
        for xy in points:
            x,y=s.project_point(*xy)
            s.canvas.event_generate('<Button-1>',x=round(x),y=round(y))
            s.canvas.event_generate('<ButtonRelease-1>',x=round(x),y=round(y))
            root.update()
        assert len(s.m['targets'])==2 and s.m['targets'][0]['pointId']=='via'
    click('経路検索')
    wait()
    assert s.commands and s.choice.current()==0,s.status.get()
    key,files=snapshot(folder,generate(s.commands).read_bytes())
    if any(files[k]!=v for k,v in original.items() if k!='program.h'): raise PermissionError
    s.trusted.add((s.m['id'],str(folder),key))
    frames=[]
    stages={}
    draw=s.draw
    def monitor(*args):
        start_draw=perf_counter()
        draw(*args)
        if s.running and s.pose[3]>0:
            stages[s.pose[3]]=(start_draw,perf_counter(),*s.draw_times)
            root.after_idle(lambda seq=s.pose[3]:frames.append((seq,perf_counter())))
    s.draw=monitor
    try:
        click('生成して実行')
        wait()
    finally:
        s.draw=draw
    assert frames and frames[-1][0]==s.world.seq
    intervals=[b[1]-a[1] for a,b in zip(frames,frames[1:])]
    assert intervals
    for i,seconds in enumerate(intervals):
        if seconds>1/60:
            seq,end=frames[i+1]
            begin,done,render,copy=stages[seq]
            print('遅延',seq,'ms 前フレーム後の待ち・描画・転送・その他・idle',
                  *(round(t*1000,2) for t in (begin-frames[i][1],render,copy,done-begin-render-copy,end-done)))
    print(name,'frames',len(frames),'avg FPS',round(len(intervals)/sum(intervals),2),
          'worst ms',round(1000*max(intervals),3),'slow',sum(t>1/60 for t in intervals),flush=True)
    print(name,len(s.world.field['objects']),s.m['targets'][-1]['xy_mm'],s.status.get(),flush=True)
    assert s.diagnostic['exitCode']==0 and s.status.get().split()[2] in ('完了','搬送完了'),s.status.get()
    if name.startswith('Junior'):
        from packages import read_package,BytesIO
        import json
        _,assets,_=read_package(BytesIO(s.record),'run')
        assert json.loads(assets['conditions.json'])['provisionalScore']['total']==30
        assert '暫定 30 点' in s.status.get()
    if points:
        x,y=s.m['targets'][-1]['xy_mm']
        assert hypot(s.world.x-x,s.world.y-y)<=5
    else: assert not s.world.touching and s.world.touched=={'block'}
    before=len(s.m['targets'])
    click('リセット')
    assert s.world.seq==0 and len(s.m['targets'])==before

def compare_carry(name):
    from control_probe import original,snapshot,folder
    click('フィールド')
    if name=='合成フォーク搬送': s.open_season(ROOT/'examples/fork.wproject')
    elif name=='工具搬送例': s.open_season(ROOT/'local-data/delivery.wproject')
    else: click(name)
    click('経路')
    click('経路検索')
    wait()
    assert any(plan[0].get('approach','').startswith('進入ずれ') for plan in s.results)
    for plan in s.results:
        key,files=snapshot(folder,generate(plan).read_bytes())
        if any(files[k]!=v for k,v in original.items() if k!='program.h'): raise PermissionError
        s.trusted.add((s.m['id'],str(folder),key))
    click('候補の走行比較')
    wait(240)
    for failed,seconds,error,commands,summary in s.ranked:
        print(name,failed,commands[0].get('approach','標準'),summary,flush=True)
    assert s.ranked and not s.ranked[0][0]
    if name=='工具搬送例':
        assert '暫定 43 点' in s.ranked[0][4]
        for r in s.ranked:
            if not r[0] and float(r[4].split('車体差 ')[1].split()[0])>5:
                assert '車体は5 mm圏外' in r[4]
    if name=='合成フォーク搬送':
        assert s.ranked[0][2]<2
        rejected=next(i for i,r in enumerate(s.ranked) if r[0])
        s.choice.current(rejected)
        s.choice.event_generate('<<ComboboxSelected>>')
        root.update()
        click('生成して実行')
        assert not s.running and '不成立' in s.status.get()
        index=next(i for i,r in enumerate(s.ranked) if not r[0] and r[3][0].get('approach'))
        s.choice.current(index)
        s.choice.event_generate('<<ComboboxSelected>>')
        root.update()
        assert s.commands is s.ranked[index][3]
        click('生成して実行')
        wait()
        print(s.status.get(),flush=True)
        assert '搬送完了' in s.status.get() and not s.world.touching


if __name__=='__main__':
    root=tk.Tk()
    root.geometry('1280x800')
    try:
        s=Studio(root,False)
        root.geometry('1280x800')
        root.update()
        with TemporaryDirectory(dir=ROOT/'.build') as tmp:
            s.local=Path(tmp)/'preferences.json'
            import sys
            if '--junior' in sys.argv:
                check('Junior 2026 機体付き',[(566,573),(628,573)])
                sys.exit(0)
            if '--carry' in sys.argv:
                compare_carry('合成フォーク搬送')
                compare_carry('工具搬送例')
                sys.exit(0)
            if '--changed' in sys.argv:
                check('Senior 2026 機体付き',[(315,187),(210,187)],(430,187,180))
                check('Junior 2026 機体付き',[(551,573),(480,573)],(630,573,180))
                sys.exit(0)
            check('合成フォーク搬送',[])
            check('Senior 2026 機体付き',[(325,187),(451,187)])
            check('Junior 2026 機体付き',[(566,573),(628,573)])
    finally: root.destroy()
