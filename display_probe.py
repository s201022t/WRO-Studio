"""同じTk画面とカメラでマット解像度だけを変更。画像はローカル限定。"""
from time import perf_counter
from PIL import ImageTk, ImageChops
import course_ui_probe as ui
from studio import Studio, ROOT, tk


def compare(s, name):
    ui.click('フィールド')
    ui.click(name+' 2026 機体付き')
    assert s.mat[:2]==(4724,2286)
    s.view.set(True)
    s.zoom,s.angle,s.tilt,s.pan=2,.12,.76,(0,0)
    data=s.photo.tk.call(str(s.photo),'data','-format','ppm')
    low=(2362,1143,data[-2362*1143*3:])
    frames=[]
    for label,mat in [('before',low),('after',s.mat)]:
        s.renderer.load(mat,s.visuals,s.world.scene)
        s.frame_size=None
        s.draw()
        ui.root.update_idletasks()
        image=ImageTk.getimage(s.texture).convert('RGB')
        image.save(out/f'{name}-{label}.png')
        frames.append(image)
    assert ImageChops.difference(*frames).getbbox()
    t=perf_counter()
    ui.click('90°')
    print(name,frames[0].size,round((perf_counter()-t)*1000,2),'ms')
    ui.click('機体')
    preview=ImageTk.getimage(s.texture).convert('RGB')
    assert any(abs(r-181)<=1 and abs(g-194)<=1 and abs(b-201)<=1
               for r,g,b in preview.getdata())
    preview.save(out/f'{name}-robot.png')


if __name__=='__main__':
    out=ROOT/'.build'/'comparison'
    out.mkdir(parents=True,exist_ok=True)
    ui.root=tk.Tk()
    try:
        s=Studio(ui.root,False)
        s.local=out/'preferences.json'
        ui.root.geometry('1280x800')
        ui.root.update()
        for name in ('Senior','Junior'):
            compare(s,name)
    finally:
        ui.root.destroy()
