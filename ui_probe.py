"""承認済みの固定入力を使う非表示の画面統合試験。"""
import tempfile
from threading import Thread
from time import monotonic
from studio import Studio,tk,replace_asset,save_project
from host import snapshot
from route import generate
from pathlib import Path

root = tk.Tk()
root.withdraw()
s = Studio(root,restore=False)
s.canvas.winfo_width = lambda: 1100
s.canvas.winfo_height = lambda: 600


def await_idle(timeout):
    deadline = monotonic()+timeout
    while s.running:
        root.update()
        if monotonic()>deadline:
            s.stop.set()
            raise TimeoutError
        root.after(5)


try:
    trusted,original = snapshot(s.folder)
    if trusted!='42cce79e807c8b3f521d9f047c6b5be9c0af5eec2eb9bc87d8a23ae676048ea4':
        raise PermissionError
    s.search_route()
    await_idle(12)
    program = generate(s.commands).read_bytes()
    digest,files = snapshot(s.folder,program)
    if any(files[k]!=v for k,v in original.items() if k!='program.h'):
        raise PermissionError
    s.m,s.assets = replace_asset(s.m,s.assets,'source',program)
    s.running = True
    Thread(target=s.worker,args=(digest,program)).start()
    await_idle(55)
    print(s.status.get(),s.pose[:4])
    assert '完了' in s.status.get() and abs(s.pose[0]-450)<1 and abs(s.pose[1]-700)<1
    s.reset()
    s.commit_field(s.world.field,51)
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp)/'demo.wproject'
        save_project(path,s.m,s.assets)
        before = s.state()
        s.load(path)
        assert s.state()[:5]==before[:5] and s.assets[s.m['source']['path']]==program
        print('saved',s.m['seed'],s.world.field['revision'])
finally:
    root.destroy()

