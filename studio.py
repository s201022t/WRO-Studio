import base64
from evaluation import evaluate,assess
import json
import numpy as np
from records import run_file
from cad import load_mesh,visual_glb
from contacts import layout
from packages import encode_package,save_new
from tkinter import simpledialog
from copy import deepcopy
from math import degrees,radians,isfinite
from route import candidates, generate
import queue
import threading
import time
import tkinter as tk
from tkinter import ttk, filedialog, messagebox
from pathlib import Path
from io import BytesIO
from packages import replace_asset, sha256, ROOT, read_package, save_project
from host import launch, snapshot
from world import World, cos, sin


class Studio:
    def __init__(self, root,restore=True):
        self.root = root
        root.title('WRO Studio')
        root.geometry(f'{min(1080,root.winfo_screenwidth()-36)}x{min(680,root.winfo_screenheight()-115)}')
        self.events = queue.Queue()
        self.trusted = set()
        self.zoom = 1
        self.pan = (0,0)
        self.folder = ROOT.parent/'WRO2027/Robot/include'
        self.running = self.close_pending = self.reset_pending = False
        self.stop = threading.Event()
        self.status = tk.StringVar(value='待機中')
        self.title = tk.StringVar()
        self.view = tk.BooleanVar()
        self.correct = tk.BooleanVar()
        root.minsize(800,510)
        self.mode=tk.StringVar(value='シミュレーション')
        self.edit=tk.BooleanVar()
        self.estimate=tk.StringVar()
        self.details=tk.StringVar()
        style=ttk.Style()
        style.theme_use('clam')
        style.configure('.',font=('Yu Gothic UI',10),background='#f8fafc',foreground='#203648')
        style.configure('TButton',padding=(8,5),borderwidth=0,background='#e6edf3')
        style.map('TButton',background=[('active','#d3e6ea')])
        style.configure('Main.TButton',background='#08695f',foreground='white')
        style.map('Main.TButton',background=[('active','#09524b')])
        style.configure('Nav.TRadiobutton',indicatorrelief='flat',padding=(8,12),background='#183448',foreground='#d7e3ef')
        style.layout('Nav.TRadiobutton',[('Radiobutton.padding',{'sticky':'nswe','children':[
            ('Radiobutton.label',{'sticky':'w'})]})])
        style.map('Nav.TRadiobutton',background=[('selected','#0e736b'),('active','#29526a')],foreground=[('selected','white')])
        bar=ttk.Frame(root,padding=(14,10))
        bar.pack(fill='x')
        ttk.Label(bar,text='WRO Studio',font=('Segoe UI',14,'bold'),foreground='#08695f').pack(side='left')
        ttk.Label(bar,textvariable=self.title,width=21).pack(side='left',padx=18)
        ttk.Checkbutton(bar,text='立体表示',variable=self.view,command=self.draw).pack(side='right')
        for label,cmd in [('別名保存',self.save),('開く',self.open)]:
            ttk.Button(bar,text=label,command=cmd).pack(side='right',padx=5)
        controls=ttk.Frame(root,padding=(12,10))
        controls.pack(side='bottom',fill='x')
        for label,cmd in [('実行',self.run),('停止',self.stop.set),('リセット',self.reset)]:
            ttk.Button(controls,text=label,command=cmd,style='Main.TButton' if label=='実行' else 'TButton').pack(side='left',padx=3)
        ttk.Label(controls,textvariable=self.status).pack(side='left',padx=10)
        left=tk.Frame(root,bg='#183448',pady=12)
        left.pack(side='left',fill='y')
        self.panels={}
        for title in ('シミュレーション','経路','機体','フィールド'):
            ttk.Radiobutton(left,text=title,value=title,variable=self.mode,style='Nav.TRadiobutton',
                            command=self.switch).pack(fill='x')
            panel=ttk.Frame(root,padding=12)
            self.panels[title]=panel
            ttk.Label(panel,text=title,font=('Yu Gothic UI',12,'bold')).pack(anchor='w',pady=(0,12))
        sim,routebar,robot,field=self.panels.values()
        def button(parent,label,cmd,main=False):
            ttk.Button(parent,text=label,command=cmd,style='Main.TButton' if main else 'TButton').pack(fill='x',pady=3)
        ttk.Label(sim,textvariable=self.details,wraplength=168,justify='left').pack(anchor='w',pady=(0,12))
        button(sim,'制御フォルダー',self.choose)
        button(sim,'走行結果を保存',self.export_run)
        button(sim,'走行を比較',self.compare_runs)
        ttk.Checkbutton(routebar,text='クリックで目標追加',variable=self.edit).pack(anchor='w')
        ttk.Label(routebar,text='右クリックで点を編集',foreground='#587384').pack(anchor='w',pady=5)
        button(routebar,'最後の点を削除',self.remove)
        button(routebar,'経路検索',self.search_route,True)
        self.choice=ttk.Combobox(routebar,width=17,state='readonly')
        self.choice.pack(fill='x',pady=(12,3))
        self.choice.bind('<<ComboboxSelected>>',self.select_candidate)
        ttk.Label(routebar,textvariable=self.estimate,wraplength=165).pack(anchor='w',pady=4)
        button(routebar,'候補の走行比較',self.compare_routes)
        button(routebar,'生成して実行',self.generated_run,True)
        button(robot,'機体を開く',lambda:self.import_file('robot','wrobot'))
        button(robot,'車体CADを取り込む',self.cad)
        button(robot,'機体寸法',self.dimensions)
        button(robot,'機体を書き出す',lambda:self.export_file('robot','wrobot'))
        ttk.Separator(robot).pack(fill='x',pady=10)
        button(robot,'補正を開く',lambda:self.import_file('calibration','wcal'))
        button(robot,'補正の比較',self.compare)
        button(robot,'補正を書き出す',lambda:self.export_file('calibration','wcal'))
        ttk.Checkbutton(robot,text='走行時に補正を試用',variable=self.correct).pack(anchor='w',pady=6)
        button(field,'フィールドを開く',lambda:self.import_file('field','wfield'))
        button(field,'寸法と開始位置',self.field_settings)
        button(field,'配置をシャッフル',self.shuffle)
        button(field,'物体を移動',self.move_item)
        button(field,'フィールドを書き出す',lambda:self.export_file('field','wfield'))
        self.canvas=tk.Canvas(root,bg='#e7edf1',highlightthickness=0)
        self.canvas.pack(fill='both',expand=True)
        self.switch()
        self.local=ROOT/'.build'/'last.json'
        self.last=None
        try:
            if not restore: raise ValueError
            prefs=json.loads(self.local.read_text(encoding='utf8'))
            folder=Path(prefs['folder'])
            if folder.is_absolute() and folder.drive and len(folder.drive)==2 and folder.is_dir():
                self.folder=folder
            path=Path(prefs['project'])
            if len(path.drive)!=2 or not path.is_absolute(): raise ValueError
            self.load(path)
        except Exception:
            self.load(ROOT/'examples/demo.wproject')
        self.canvas.bind('<MouseWheel>',self.wheel)
        self.canvas.bind('<Button-3>',self.edit_target)
        self.canvas.bind('<Button-2>',lambda e:setattr(self,'origin',(e.x-self.pan[0],e.y-self.pan[1])))
        self.canvas.bind('<B2-Motion>',self.drag)
        root.bind('<Escape>',lambda e:self.stop.set())
        root.bind('<Control-o>',lambda e:self.open())
        root.bind('<Control-s>',lambda e:self.save())
        root.bind('<Home>',lambda e:self.home())
        self.canvas.bind('<Button-1>',self.add)
        self.canvas.bind('<Configure>',self.draw)
        root.protocol('WM_DELETE_WINDOW',self.close)
        root.after(20,self.poll)

    def switch(self):
        for panel in self.panels.values(): panel.pack_forget()
        self.panels[self.mode.get()].pack(side='right',fill='y',before=self.canvas)
        if self.mode.get()!='経路': self.edit.set(False)

    def load(self,path):
        m,a,children = read_package(path,'project')
        self.install(m,a)
        self.last=Path(path).resolve()

    def remember(self):
        if not self.last: return
        try:
            self.local.parent.mkdir(exist_ok=True)
            self.local.write_text(json.dumps(dict(folder=str(self.folder),project=str(self.last))),encoding='utf8')
        except OSError:
            self.status.set('次回起動用のパスを保存できませんでした')

    def import_file(self,key,ext):
        if self.running: return
        path = filedialog.askopenfilename(filetypes=[(ext,'*.'+ext)])
        if not path: return
        try:
            self.install(*replace_asset(self.m,self.assets,key,Path(path).read_bytes()))
        except Exception as e: messagebox.showerror('取込失敗',str(e)[:400])

    def dimensions(self):
        r=self.world.robot
        messagebox.showinfo('機体寸法','包絡寸法 %.1f × %.1f mm\nトレッド %.1f mm\n車輪径 %.1f / %.1f mm\nラインセンサー %d 個・サーボ %d 個' %
            (2*self.world.extent[0],2*self.world.extent[1],self.world.track,
             *(w['diameter_mm']['value'] for w in r['wheels']),len(r['lineSensors']),len(r['servos'])))

    def cad(self):
        if self.running: return
        path=filedialog.askopenfilename(filetypes=[('車体CAD','*.glb *.stl *.step *.stp')])
        if not path: return
        try:
            ext=Path(path).suffix[1:].lower()
            scale=1
            if ext=='stl':
                scale=simpledialog.askfloat('STL単位','1単位あたりのmm',initialvalue=1,minvalue=.000001)
                if scale is None: return
            mesh=load_mesh(Path(path).read_bytes(),ext,scale)
            dims=np.ptp(mesh,axis=(0,1))
            if not messagebox.askokcancel('車体寸法','%.2f × %.2f × %.2f mm\n車体中心に合わせて外接箱を接触形状に使用します。質量と車輪・関節位置は維持します。'%tuple(dims)): return
            r,assets,_=read_package(BytesIO(self.assets[self.m['robot']['path']]),'robot')
            base=next(p for p in r['parts'] if p['id'] not in {s['partId'] for s in r['servos']})
            from uuid import uuid4
            name='visual/'+uuid4().hex+'.glb'
            assets[name]=visual_glb(mesh)
            base['visual']=name
            base['shape']=dict(kind='box',size_mm=dims.tolist())
            r['assets'].append(dict(path=name,sha256=sha256(assets[name]).hexdigest()))
            r['revision']+=1
            self.install(*replace_asset(self.m,self.assets,'robot',encode_package(r,assets)))
        except Exception as e: messagebox.showerror('CAD読込失敗',str(e)[:400])

    def export_run(self):
        if self.running or not self.record:
            return messagebox.showinfo('走行結果','走行後に書き出してください')
        path = filedialog.asksaveasfilename(defaultextension='.wrun')
        if path:
            try:
                save_new(path,self.record)
            except OSError as e: messagebox.showerror('保存失敗',str(e))

    def export_file(self,key,ext):
        if key not in self.m:
            return messagebox.showinfo('書き出し','未登録です')
        path = filedialog.asksaveasfilename(defaultextension='.'+ext)
        if path:
            try:
                save_new(path,self.assets[self.m[key]['path']])
            except OSError as e: messagebox.showerror('保存失敗',str(e))

    def commit_field(self,f,seed=None):
        try:
            field = layout(self.world.robot,f,seed)
            field['revision'] += 1
            _,assets,_ = read_package(BytesIO(self.assets[self.m['field']['path']]),'field')
            m,a = replace_asset(self.m,self.assets,'field',encode_package(field,assets))
            if seed is not None: m['seed'] = seed
            self.install(m,a)
        except Exception as e: messagebox.showerror('配置できません',str(e)[:300])

    def shuffle(self):
        if self.running: return
        seed = simpledialog.askinteger('配置','シード',minvalue=0,maxvalue=2147483647,initialvalue=self.m['seed'])
        if seed is not None: self.commit_field(self.world.field,seed)

    def field_settings(self):
        if self.running: return
        f = deepcopy(self.world.field)
        pose = f['startPose']
        vals = [*f['size_mm'],*pose[:2],degrees(pose[5])]
        raw = simpledialog.askstring('フィールド','幅 高さ 開始X 開始Y（mm） 向き（度）',initialvalue=' '.join(map(str,vals)))
        if not raw: return
        try:
            w,h,x,y,t = map(float,raw.split())
            if not all(map(isfinite,(w,h,x,y,t))) or min(w,h)<=0: raise ValueError
        except ValueError: return messagebox.showerror('入力エラー','数値を5個入力してください')
        f['size_mm'] = [w,h]
        pose[0],pose[1],pose[5] = x,y,radians(t)
        self.commit_field(f)

    def move_item(self):
        if self.running: return
        f = deepcopy(self.world.field)
        ids = [o['id'] for o in f['objects']]
        if not ids: return messagebox.showinfo('物体','物体がありません')
        name = simpledialog.askstring('物体ID','、'.join(ids),initialvalue=ids[0])
        if name is None: return
        if name not in ids: return messagebox.showerror('物体','該当する物体がありません')
        pose = f['objects'][ids.index(name)]['pose']
        raw = simpledialog.askstring('物体の位置','X Y（mm）',initialvalue=' '.join(map(str,pose[:2])))
        if not raw: return
        try: pose[0],pose[1] = map(float,raw.split())
        except ValueError: return messagebox.showerror('入力エラー','数値を2個入力してください')
        self.commit_field(f)

    def compare_runs(self):
        from metrics import compare
        try:
            runs=[]
            for title in ('基準の走行を選択','比較する走行を選択'):
                path=filedialog.askopenfilename(title=title,filetypes=[('走行記録','*.wrun')])
                if not path: return
                runs.append(read_package(path,'run'))
            result=compare(*runs)
            messagebox.showinfo('走行比較','共通観測点 %(n)d 件\n位置RMSE %(rmse_mm).2f mm\n95パーセンタイル %(p95_mm).2f mm\n最大 %(max_mm).2f mm\n最大横ずれ %(lateral_mm).2f mm\n最終観測点差 %(endpoint_mm).2f mm\n角度差 %(endpoint_rad).4f rad\n時間差 %(time_error_s).3f 秒'%result)
        except Exception as e: messagebox.showerror('比較できません',str(e)[:400])

    def compare(self):
        if not self.cal:
            return messagebox.showinfo('補正','補正が登録されていません')
        c = self.cal
        rows = ['ファイル記載値（今回の走行結果ではありません）',
                {'candidate':'候補','validated':'検証済み','rejected':'不採用'}[c['adoption']],
                f"機体 {c['robotId']} 版 {c['robotRevision']}　路面 {c['surfaceId']}",
                f"学習 {len(c['fitRunIds'])} 件　独立検証 {len(c['holdoutRunIds'])} 件",
                c['sourceSha256']]
        rows.extend(f'{k} = {v}' for k,v in c['conditions'].items())
        labels=dict(rmse_mm='位置RMSE (mm)',endpoint_mm='終点差 (mm)',
                    endpoint_rad='角度差 (rad)',time_error_s='時間差 (秒)')
        for key in c['baseline']:
            rows.append(f"{labels[key]}    {c['baseline'][key]} → {c['corrected'].get(key)}")
        messagebox.showinfo('補正前 → 補正後','\n'.join(rows))

    def install(self,m,a):
        r,robot_assets,_ = read_package(BytesIO(a[m['robot']['path']]),'robot')
        visuals={}
        names={s['partId']:'arm'+str(i) for i,s in enumerate(r['servos'])}
        fixed=0
        for part in r['parts']:
            if part['id'] not in names:
                names[part['id']]='body'+str(fixed)
                fixed+=1
            if part.get('visual'):
                mesh=load_mesh(robot_assets[part['visual']],'glb')
                visuals[names[part['id']]]=mesh
        cal = read_package(BytesIO(a[m['calibration']['path']]),'calibration')[0] if 'calibration' in m else None
        f,assets,_ = read_package(BytesIO(a[m['field']['path']]),'field')
        if f.get('mat'):
            image=assets[f['mat']]
            if image[:8]!=b'\x89PNG\r\n\x1a\n' or int.from_bytes(image[16:20],'big')*int.from_bytes(image[20:24],'big')>4000000:
                raise ValueError('マットには400万画素以下のPNGを指定してください')
            photo = tk.PhotoImage(data=base64.b64encode(image))
        else:
            photo = tk.PhotoImage(width=1,height=1)
            photo.put('white',to=(0,0))
        width,height = photo.width(),photo.height()
        if width*height > 4000000:
            raise ValueError('マット画像が大きすぎます')
        rgb = photo.tk.call(str(photo),'data','-format','ppm')
        data = rgb[-3*width*height:]
        w,h = f['size_mm']
        def sample(x,y):
            if not (0<=x<w and 0<=y<h):
                return 1
            k = (int(x*width/w)+(height-1-int(y*height/h))*width)*3
            level=sum(data[k:k+3])/765
            ref=f['reflectance']
            return ref['black']+(ref['white']-ref['black'])*level
        meshes={}
        shapes=[(names[p['id']],p,robot_assets) for p in r['parts']]
        shapes.extend(('item'+str(i),o,assets) for i,o in enumerate(f['objects']))
        for name,obj,files in shapes:
            shape=obj['shape']
            if shape['kind']=='hull':
                path=shape.get('mesh')
                if not path or path not in files: raise ValueError('凸包用の資産が必要です')
                meshes[name]=load_mesh(files[path],path.rsplit('.',1)[-1].lower())
                visuals.setdefault(name,meshes[name])
            elif shape['kind']=='cylinder' and name not in visuals:
                import trimesh
                d,_,hmm=shape['size_mm']
                visuals[name]=trimesh.creation.cylinder(radius=d/2,height=hmm,sections=16).triangles
        world = World(r,f,sample,meshes)
        self.m,self.assets,self.world,self.photo = m,a,world,photo
        world.seed=m['seed']
        self.cal = cal
        self.correct.set(False)
        self.visuals=visuals
        self.mat = width,height,data
        self.cached = None
        self.invalidate()
        self.title.set('合成デモ' if m['id']=='demo-project' and m['name']=='合成デモ project' else m['name'])
        self.details.set(f"機体\n{r['name']}\n\nフィールド\n{f['name']}\n{w:g} × {h:g} mm")
        self.view.set(m['view']=='3d')
        self.reset()

    def open(self):
        if self.running: return
        path = filedialog.askopenfilename(filetypes=[('プロジェクト','*.wproject')])
        if path:
            try:
                self.load(path)
                self.remember()
            except Exception as e: messagebox.showerror('読込失敗',str(e)[:400])

    def save(self):
        if self.running: return
        path = filedialog.asksaveasfilename(defaultextension='.wproject')
        if path:
            m = dict(self.m,revision=self.m['revision']+1,view='3d' if self.view.get() else '2d')
            try:
                save_project(path,m,self.assets)
                self.m = m
                self.last=Path(path).resolve()
                self.remember()
                self.status.set('保存しました')
            except Exception as e: messagebox.showerror('保存失敗',str(e)[:400])

    def choose(self):
        if self.running: return
        folder = filedialog.askdirectory(title='program.h を含む include を選択')
        if folder:
            self.folder = Path(folder)
            self.remember()
            self.status.set(str(self.folder))

    def reset(self):
        if self.running:
            self.reset_pending = True
            self.stop.set()
            return
        self.world.calibrate()
        self.record = None
        self.world.reset()
        self.pose = self.state()
        self.trail = []
        self.status.set('合成設定　待機中')
        self.draw()

    def state(self):
        w = self.world
        return w.x,w.y,w.yaw,w.seq,tuple(w.boxes),w.scene.shapes()

    def compare_routes(self):
        if self.running: return
        if not self.results:
            self.status.set('先に経路を検索してください')
            return
        if self.correct.get():
            self.status.set('候補ごとにソースが異なります。補正試用を解除して比較してください')
            return
        inputs=[]
        try:
            for commands in self.results:
                path=generate(commands)
                source=path.read_bytes()
                digest,_=snapshot(self.folder,source)
                inputs.append((commands,digest,source))
        except Exception as e:
            messagebox.showerror('比較準備失敗',str(e))
            return
        info='\n'.join(r[1] for r in inputs)
        keys={(self.m['id'],str(self.folder),r[1]) for r in inputs}
        if not keys<=self.trusted and not messagebox.askyesno('候補の信頼確認',
                f'{self.folder}\n{info}\nこの制御コードと生成した{len(inputs)}件の候補を信頼して、PC権限でビルド・仮想走行しますか？'):
            return
        self.trusted.update(keys)
        self.running=True
        self.stop.clear()
        self.status.set('候補を合成設定で試験中')
        def work():
            try:
                results=evaluate(self.folder,self.world,self.m['targets'][-1],inputs,self.stop)
                self.events.put((results,'comparison'))
            except Exception as e: self.events.put((self.state(),str(e)))
        threading.Thread(target=work).start()

    def select_candidate(self,event=None):
        idx=self.choice.current()
        if idx<0: return
        self.commands=self.results[idx]
        if self.ranked: self.status.set(self.ranked[idx][4])
        self.estimate.set('予測 %.2f 秒（未校正）' % sum(c['seconds'] for c in self.commands))
        self.draw()

    def invalidate(self):
        self.ranked=[]
        self.results=[]
        self.choice.set('')
        self.choice.configure(values=[])
        self.commands = []
        self.estimate.set('')

    def home(self):
        self.zoom,self.pan=1,(0,0)
        self.draw()

    def wheel(self,event):
        factor=1.2 if event.delta>0 else 1/1.2
        z=min(2.5,max(.5,self.zoom*factor))
        ratio=z/self.zoom
        dx=event.x-self.canvas.winfo_width()/2
        dy=event.y-self.canvas.winfo_height()/2
        self.pan=(dx+(self.pan[0]-dx)*ratio,dy+(self.pan[1]-dy)*ratio)
        self.zoom=z
        self.draw()

    def drag(self,event):
        self.pan=event.x-self.origin[0],event.y-self.origin[1]
        self.draw()

    def edit_target(self,event):
        if self.mode.get()!='経路' or self.running or not self.m['targets']: return
        def distance(t):
            x,y=self.project_point(*t['xy_mm'])
            return (x-event.x)**2+(y-event.y)**2
        target=min(self.m['targets'],key=distance)
        if distance(target)>900: return
        menu=tk.Menu(self.root,tearoff=False)
        def change(mode):
            target['mode']=mode
            self.invalidate()
            self.draw()
        def heading():
            angle=simpledialog.askfloat('目標姿勢','向き（度・反時計回り）',minvalue=-360,maxvalue=360)
            if angle is not None:
                target['yaw_rad']=radians(angle)
                self.invalidate()
                self.draw()
        for label,mode in [('自動','auto'),('前進','straight'),('後進','reverse'),('ライン直進','line')]:
            menu.add_command(label=label,command=lambda m=mode:change(m))
        menu.add_command(label='向きの指定',command=heading)
        menu.add_command(label='向きを自由にする',command=lambda:(target.update(yaw_rad=None),self.invalidate(),self.draw()))
        menu.add_command(label='この点を削除',command=lambda:(self.m['targets'].remove(target),self.invalidate(),self.draw()))
        menu.tk_popup(event.x_root,event.y_root)

    def add(self,event):
        if not self.edit.get() or self.running: return
        from uuid import uuid4
        w,h = self.world.field['size_mm']
        x = w/2+(event.x-self.canvas.winfo_width()/2-self.pan[0])/self.scale
        y = h/2-(event.y-self.canvas.winfo_height()/2-self.pan[1])/self.scale/(.72 if self.view.get() else 1)
        if 0<=x<=w and 0<=y<=h:
            self.m['targets'].append(dict(id='g'+uuid4().hex,xy_mm=[x,y],yaw_rad=None,mode='auto',stop=True))
            self.invalidate()
            self.draw()

    def remove(self):
        if not self.running and self.m['targets']:
            self.m['targets'].pop()
            self.invalidate()
            self.draw()

    def search_route(self):
        if self.running: return
        self.invalidate()
        self.reset()
        self.stop.clear()
        self.running = True
        self.status.set('経路検索中')
        def work():
            try:
                result = candidates(self.world.robot,self.world.field,self.m['targets'],self.stop,self.world.reflectance)
                self.events.put((result,'route'))
            except Exception as e:
                self.events.put((self.state(),str(e) or '検索失敗'))
        threading.Thread(target=work).start()

    def generated_run(self):
        if self.running: return
        if self.ranked and self.ranked[self.choice.current()][0]:
            self.status.set('試験不成立の候補です')
            return
        if not self.commands:
            self.status.set('先に経路を検索してください')
            return
        try:
            path = generate(self.commands)
            self.run(path)
        except Exception as e: messagebox.showerror('生成失敗',str(e))

    def run(self,path=None):
        if self.running: return
        program = path.read_bytes() if path else None
        try: digest,files = snapshot(self.folder,program)
        except Exception as e:
            messagebox.showerror('制御コードを確認してください',str(e))
            return
        key = (self.m['id'],str(self.folder),digest)
        if key not in self.trusted and not messagebox.askyesno('信頼の確認',f'{path or self.folder / "program.h"}\n{self.folder}\n{digest}\nこのフォルダーの C++ を信頼し、PC 権限でビルド・実行しますか？\n合成設定のみ。実機への書き込みはありません。'):
            return
        self.trusted.add(key)
        self.reset()
        try:
            source = files['program.h']
            if self.correct.get():
                if not self.cal: raise ValueError('補正ファイルを選択してください')
                self.world.calibrate(self.cal,digest)
                conditions='\n'.join(f'{k} = {v}' for k,v in self.cal['conditions'].items())
                if not messagebox.askyesno('補正の測定条件',conditions+'\n荷重などの条件が一致し、補正を試用しますか？'):
                    self.world.calibrate()
                    return
            if program:
                self.m,self.assets = replace_asset(self.m,self.assets,'source',source)
        except Exception as e:
            messagebox.showerror('実行準備失敗',str(e))
            return
        self.stop.clear()
        self.running = True
        self.status.set('ビルド中')
        cal_id = self.cal['id'] if self.correct.get() else None
        threading.Thread(target=self.worker,args=(digest,program,cal_id)).start()

    def worker(self,digest,program,cal_id=None):
        try:
            with launch(self.folder,digest,self.stop,True,program) as p:
                start = time.monotonic()
                while not self.world.tick(p):
                    if self.world.seq%16==0:
                        self.events.put((self.state(),None))
                        self.stop.wait(max(0,start+self.world.seq*.001-time.monotonic()))
                if p.wait(timeout=1): raise RuntimeError('異常終了')
            result = '完了'
            if program and self.m['targets']:
                error,angle,failed=assess(self.world,self.m['targets'][-1])
                if failed:
                    result=f'経路不成立　終点差 {error:.2f} mm・{angle:.2f} 度'
        except Exception as e:
            result = str(e) or '実行失敗'
        if self.world.seq:
            status = 'finished' if result=='完了' else ('stopped' if self.stop.is_set() else 'error')
            try:
                self.record = run_file(self.world,digest,self.m['seed'],status,cal_id)
                result += f'  接触 {self.world.collisions} 回'
                score=self.world.score()
                if score is not None: result+=f'  暫定 {score:g} 点'
            except Exception as e:
                result += ' 記録失敗 '+str(e)
        self.events.put((self.state(),result))

    def close(self):
        if self.running:
            self.close_pending = True
            self.stop.set()
        else: self.root.destroy()

    def poll(self):
        self.choice.configure(state='disabled' if self.running else 'readonly')
        while not self.events.empty():
            pose,msg = self.events.get()
            if msg=='comparison':
                self.running=False
                if self.close_pending: return self.close()
                if self.reset_pending:
                    self.reset_pending=False
                    self.reset()
                    continue
                self.ranked=pose
                self.results=[r[3] for r in pose]
                labels=[('不成立' if r[0] else '完走')+f' {i+1}' for i,r in enumerate(pose)]
                self.choice.configure(values=labels)
                self.choice.current(0)
                self.select_candidate()
                messagebox.showinfo('走行比較（合成条件）','\n'.join(k+'　'+r[4] for k,r in zip(labels,pose)))
                continue
            if msg=='route':
                self.running = False
                if self.close_pending: return self.close()
                if self.reset_pending:
                    self.reset_pending=False
                    self.reset()
                    continue
                self.results=pose
                self.choice.configure(values=[f'候補 {i+1}　{len(cs)} 動作' for i,cs in enumerate(pose)])
                self.choice.current(0)
                self.select_candidate()
                self.status.set('経路候補を表示中')
                self.draw()
                continue
            self.pose = pose
            self.trail.append(self.pose[:2])
            self.draw()
            self.status.set(f'{self.pose[3]/1000:.3f} 秒  '+(msg or '走行中')[:80])
            if msg:
                self.running = False
                if self.close_pending: return self.close()
                if self.reset_pending:
                    self.reset_pending = False
                    self.reset()
                elif len(msg)>80: messagebox.showerror('実行失敗',msg)
        self.root.after(6 if self.running else 40,self.poll)

    def draw(self,*_):
        canvas = self.canvas
        canvas.delete('all')
        width,height = canvas.winfo_width(),canvas.winfo_height()
        w,h = self.world.field['size_mm']
        tilted = self.view.get()
        scale = max(.001,min((width-48)/w,(height-60)/h))
        scale *= self.zoom
        self.scale = scale
        cx,cy=width/2+self.pan[0],height/2+self.pan[1]
        def point(x,y,z=0):
            return (cx+(x-w/2)*scale,cy+((h/2-y)*(.72 if tilted else 1)-z*(.69 if tilted else 0))*scale)
        self.project_point=point
        canvas.create_rectangle(*point(0,0),*point(w,h),fill='white',outline='#778899')
        mw,mh = max(1,round(w*scale)),max(1,round(h*scale*(.72 if tilted else 1)))
        if self.cached != (mw,mh):
            sw,sh,data = self.mat
            rows = {}
            image = bytearray(f'P6\n{mw} {mh}\n255\n'.encode())
            indices = [3*(x*sw//mw) for x in range(mw)]
            for y in range(mh):
                offset = (y*sh//mh)*sw*3
                if offset not in rows:
                    rows[offset] = b''.join(data[offset+i:offset+i+3] for i in indices)
                image.extend(rows[offset])
            self.texture = tk.PhotoImage(data=bytes(image),format='ppm')
            self.cached = mw,mh
        canvas.create_image(cx,cy,image=self.texture)
        for rule in self.world.field['scoreRules']:
            x1,y1,x2,y2=rule['zone_mm']
            canvas.create_rectangle(*point(x1,y1),*point(x2,y2),outline='#45945a',dash=(5,3))
        if self.commands:
            points = [point(*self.world.field['startPose'][:2])]+[point(*xy) for c in self.commands for xy in c.get('samples',[(c['x'],c['y'])])]
            canvas.create_line(points,fill='#315b96',dash=(6,4),width=2)
        for i,t in enumerate(self.m['targets']):
            canvas.create_text(*point(*t['xy_mm']),text='◎ '+str(i+1)+{'straight':' 前','reverse':' 後','line':' 線'}.get(t['mode'],''),fill='#095b56')
        if len(self.trail)>1:
            canvas.create_line([point(*v) for v in self.trail],fill='#108e87',width=2)
        x,y,yaw,_,_,shapes = self.pose
        faces = []
        for name,center,rotation,size in shapes:
            color = ('#e39b47' if name.startswith('item') else '#233343' if name.startswith('wheel')
                     else '#46b4ab' if name.startswith('arm') else '#146f82')
            if name in self.visuals:
                mesh = self.visuals[name] @ rotation.T + center
                if len(mesh)<=1200:
                    for face in mesh:
                        depth=face[:,2].mean()-(face[:,1].mean()*.96 if tilted else 0)
                        faces.append((depth,[point(*v) for v in face],color))
                else:
                    from cad import outline
                    pts=mesh.reshape(-1,3)
                    xy=np.column_stack((pts[:,0],pts[:,1]+pts[:,2]*(.69/.72 if tilted else 0)))
                    faces.append((center[2]-(center[1]*.96 if tilted else 0),
                                  [point(*v) for v in outline(xy)],color))
                continue
            vertices = np.array([[i,j,k] for i in [-1,1] for j in [-1,1] for k in [-1,1]])
            corners = (vertices*size) @ rotation.T + center
            for ids in [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]:
                face = corners[list(ids)]
                points = [point(*v) for v in face]
                a,b,c = points[:3]
                if (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])>=-1.e-8: continue
                depth = face[:,2].mean()-(face[:,1].mean()*.96 if tilted else 0)
                faces.append((depth,points,color))
        for _,points,color in sorted(faces,key=lambda item:item[0]):
            canvas.create_polygon(points,fill=color,outline='#203547')
        for sensor in self.world.sensors:
            u,v = sensor['pose'][:2]
            px,py = point(x+u*cos(yaw)-v*sin(yaw),y+u*sin(yaw)+v*cos(yaw),5)
            canvas.create_oval(px-2,py-2,px+2,py+2,fill='#f9db83',outline='')
        canvas.create_line(*point(x,y,60),*point(x+80*cos(yaw),y+80*sin(yaw),60),
                           arrow='last',width=3,fill='white')


if __name__ == '__main__':
    root = tk.Tk()
    Studio(root)
    root.mainloop()

