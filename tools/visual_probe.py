"""Capture actual mapped Windows window; review is intentionally a separate gate."""
import os
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from PIL import ImageGrab
from studio import Studio, tk


def main():
    root=tk.Tk()
    out=Path(os.environ.get('WRO_QUALITY_OUTPUT','.build/quality/visual'))/'screenshots'
    out.mkdir(parents=True,exist_ok=True)
    try:
        s=Studio(root,False)
        for width,height in [(1366,768),(1920,1080)]:
            if root.winfo_screenwidth()<width or root.winfo_screenheight()<height:
                raise RuntimeError(f'画面解像度不足: {width}x{height}')
            root.geometry(f'{width-24}x{height-80}+0+0')
            root.lift()
            for index,tab in enumerate(s.panels):
                s.mode.set(tab)
                s.switch()
                for view in (False,True):
                    s.view.set(view)
                    root.update()
                    s.draw()
                    root.update()
                    if view and not s.renderer:
                        raise RuntimeError('OpenGL描画非対応')
                    x,y=root.winfo_rootx(),root.winfo_rooty()
                    w,h=root.winfo_width(),root.winfo_height()
                    if w<width-40 or h<height-96 or x+w>root.winfo_screenwidth() or y+h>root.winfo_screenheight():
                        raise RuntimeError('指定ウィンドウ寸法・可視範囲不足')
                    grab=ImageGrab.grab(bbox=(x,y,x+w,y+h))
                    grab.save(out/f'{width}x{height}-{index}-{int(view)}.png')
                    print(tab,view,grab.size,flush=True)
    finally:
        root.destroy()

if __name__=='__main__': main()
