"""実ウィンドウのTkイベント回帰。信頼範囲はcontrol_probeと同じ。"""
from control_probe import original,snapshot,folder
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

def wait():
    start=perf_counter()
    while s.running:
        root.after(30,root.quit)
        root.mainloop()
        if perf_counter()-start>65:
            s.stop.set()
            raise TimeoutError(s.status.get())
    root.update()

def check(name,points,start=None):
    click('フィールド')
    click(name)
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
        if not s.edit.get(): click('クリックで目標追加')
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
    click('生成して実行')
    wait()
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
            if '--changed' in sys.argv:
                check('Senior 2026 機体付き',[(315,187),(210,187)],(430,187,180))
                check('Junior 2026 機体付き',[(551,573),(480,573)],(630,573,180))
                sys.exit(0)
            check('合成フォーク搬送',[])
            check('Senior 2026 機体付き',[(325,187),(451,187)])
            check('Junior 2026 機体付き',[(566,573),(628,573)])
    finally: root.destroy()
