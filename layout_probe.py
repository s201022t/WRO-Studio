"""OS設定を変更せず、Tkの換算倍率と描画領域を全組合せで検証する。"""
from studio import Studio,tk,ROOT
for percent in (100,125,150):
    root=tk.Tk()
    root.withdraw()
    root.tk.call('tk','scaling',percent/75)
    s=Studio(root,False)
    if (ROOT/'local-data/senior.wproject').exists():
        s.load(ROOT/'local-data/senior.wproject')
    for width,height in [(1366,768),(1920,1080),(2560,1440)]:
        root.geometry(f'{width}x{height}')
        for tab,p in s.panels.items():
            s.mode.set(tab)
            s.switch()
            root.update_idletasks()
            assert s.options.bbox('all')[3]>=p.winfo_reqheight()
            cw=width-p.winfo_reqwidth()-220
            ch=height-180
            assert cw>500 and ch>350
            s.canvas.winfo_width=lambda:cw
            s.canvas.winfo_height=lambda:ch
            pose=s.state()[:5]
            for view in (False,True):
                s.view.set(view)
                s.draw()
                assert pose==s.state()[:5]
                if s.renderer:
                    top,rows=s.renderer.band
                    assert (s.texture.width(),s.texture.height())==(cw,rows)
                    assert 0<=top<top+rows<=ch
        print(percent,width,height,s.options.bbox('all'),flush=True)
    root.destroy()
