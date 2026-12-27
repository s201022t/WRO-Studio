import design_tokens as ui
import environment
import dots
import first_run
from contextlib import contextmanager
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


@contextmanager
def playback_timer():
    """走行中だけWindowsのタイマー精度を要求し、停止・例外時も戻す。"""
    import sys
    timer=None
    if sys.platform=='win32':
        import ctypes
        try:
            mm=ctypes.windll.winmm
            if mm.timeBeginPeriod(1)==0: timer=mm
        except (OSError,AttributeError):
            pass
    try:
        yield
    finally:
        if timer is not None: timer.timeEndPeriod(1)


class Studio:
    def __init__(self, root,restore=True):
        self.root = root
        self.dot_directory=ROOT/'local-data/fixed-dots' if restore else None
        self.detail_panel=None
        if restore:
            from import_season import prepare_senior
            if (ROOT/'references/wro-official/2026/senior').is_dir(): prepare_senior()
        root.title('WRO Studio')
        root.geometry(f'{min(1080,root.winfo_screenwidth()-36)}x{min(680,root.winfo_screenheight()-115)}')
        self.events = queue.Queue()
        self.trusted = set()
        self.renderer=None
        self.angle=0
        self.flat_angle=0
        self.preview_active=False
        self.field_edit=tk.BooleanVar()
        self.moving_item=None
        self.tilt=.76
        self.zoom = 1
        self.pan = (0,0)
        self.folder = environment.motion()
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
        style.configure('.',font=ui.BODY,background=ui.SURFACE,foreground=ui.TEXT)
        style.configure('TButton',padding=ui.space(8,4),borderwidth=0,background=ui.CONTROL)
        style.map('TButton',background=[('active',ui.CONTROL_HOVER)])
        style.configure('Main.TButton',background=ui.PRIMARY,foreground='white')
        style.map('Main.TButton',background=[('active',ui.PRIMARY_HOVER)])
        style.configure('Nav.TRadiobutton',indicatorrelief='flat',padding=ui.space(8,12),background=ui.NAV,foreground=ui.NAV_TEXT)
        style.layout('Nav.TRadiobutton',[('Radiobutton.padding',{'sticky':'nswe','children':[
            ('Radiobutton.label',{'sticky':'w'})]})])
        style.map('Nav.TRadiobutton',background=[('selected',ui.NAV_ACTIVE),('active',ui.NAV_HOVER)],foreground=[('selected','white')])
        bar=ttk.Frame(root,padding=ui.space(16,8))
        bar.pack(fill='x')
        ttk.Label(bar,text='WRO Studio',font=ui.TITLE,foreground=ui.PRIMARY).pack(side='left')
        ttk.Label(bar,textvariable=self.title,width=21).pack(side='left',padx=ui.space(16))
        ttk.Checkbutton(bar,text='立体表示',variable=self.view,command=self.draw).pack(side='right')
        for label,cmd in [('別名保存',self.save),('開く',self.open)]:
            ttk.Button(bar,text=label,command=cmd).pack(side='right',padx=ui.space(4))
        controls=ttk.Frame(root,padding=ui.space(12,8))
        controls.pack(side='bottom',fill='x')
        for label,cmd in [('実行',self.run_selected),('停止',self.stop.set),('リセット',self.reset)]:
            ttk.Button(controls,text=label,command=cmd,style='Main.TButton' if label=='実行' else 'TButton').pack(side='left',padx=ui.space(4))
        ttk.Label(controls,textvariable=self.status).pack(side='left',padx=ui.space(8))
        left=tk.Frame(root,bg=ui.NAV,pady=ui.space(12))
        left.pack(side='left',fill='y')
        sidebar=ttk.Frame(root)
        sidebar.pack(side='right',fill='y')
        self.options=tk.Canvas(sidebar,highlightthickness=0,width=200,bg=ui.SURFACE,yscrollincrement=15)
        scroll=ttk.Scrollbar(sidebar,command=self.options.yview)
        self.options.configure(yscrollcommand=scroll.set)
        scroll.pack(side='right',fill='y')
        self.options.pack(side='left',fill='y')
        self.panelbox=ttk.Frame(self.options)
        self.options.create_window(0,0,window=self.panelbox,anchor='nw')
        def reflow(event):
            self.options.configure(width=event.width,scrollregion=(0,0,event.width,event.height))
        self.panelbox.bind('<Configure>',reflow)
        def reveal(event):
            widget=event.widget
            if not str(widget).startswith(str(self.panelbox)+'.'): return
            # スクロール直後はウィンドウの画面座標が更新されていない。
            top=-int(self.options.canvasy(0))
            current=widget
            while current is not self.panelbox:
                top+=current.winfo_y()
                current=current.master
            overflow=top+widget.winfo_height()-self.options.winfo_height()
            step=int(self.options.cget('yscrollincrement'))
            if top<0:
                self.options.yview_scroll(top//step,'units')
            elif overflow>0:
                self.options.yview_scroll((overflow+step-1)//step,'units')
        root.bind('<FocusIn>',reveal,add='+')
        def scroll_panel(event):
            if event.widget is self.options or str(event.widget).startswith(str(self.panelbox)+'.'):
                if event.delta and not isinstance(event.widget,ttk.Combobox):
                    self.options.yview_scroll(-3 if event.delta>0 else 3,'units')
        root.bind('<MouseWheel>',scroll_panel,add='+')
        self.panels={}
        for title in ('シミュレーション','経路','機体','フィールド'):
            ttk.Radiobutton(left,text=title,value=title,variable=self.mode,style='Nav.TRadiobutton',
                            command=self.switch).pack(fill='x')
            panel=ttk.Frame(self.panelbox,padding=ui.space(12))
            self.panels[title]=panel
            ttk.Label(panel,text=title,font=ui.SECTION).pack(anchor='w',pady=ui.space(0,12))
        sim,routebar,robot,field=self.panels.values()
        def button(parent,label,cmd,main=False):
            ttk.Button(parent,text=label,command=cmd,style='Main.TButton' if main else 'TButton').pack(fill='x',pady=ui.space(4))
        ttk.Label(sim,textvariable=self.details,wraplength=168,justify='left').pack(anchor='w',pady=ui.space(0,12))
        self.program=tk.StringVar(value='MOTION program.h')
        self.selector=ttk.Combobox(sim,values=[first_run.LABEL,'MOTION program.h','検索した経路','外部C++'],textvariable=self.program,state='readonly',width=19)
        self.selector.pack(fill='x',pady=ui.space(4))
        ttk.Label(left,text='実行対象',background=ui.NAV,foreground='#9ed4cd').pack(pady=ui.space(32,4))
        ttk.Label(left,textvariable=self.program,background=ui.NAV,foreground='white',wraplength=94).pack(padx=ui.space(4))
        button(sim,'制御フォルダー',self.choose)
        button(sim,'VS Code で開く',self.open_code)
        advanced=ttk.Menubutton(sim,text='詳細・実行環境')
        menu=tk.Menu(advanced,tearoff=False)
        advanced.configure(menu=menu)
        menu.add_command(label='参考ZIPを選択',command=self.select_archive)
        menu.add_command(label='環境情報',command=lambda:messagebox.showinfo('実行環境',environment.report()+'\n'+self.render_info))
        menu.add_command(label='比較した走行を開く',command=self.compare_runs)
        advanced.pack(fill='x',pady=ui.space(4))
        button(sim,'外部C++を実行',self.external_run)
        self.diagnostic=None
        button(sim,'実行ログ',self.show_log)
        button(sim,'走行結果を保存',self.export_run)
        button(sim,'採点の内訳',self.show_score)
        ttk.Label(routebar,text='クリック：目標追加\nドラッグ：移動\n右クリック：編集',foreground=ui.MUTED).pack(anchor='w',pady=ui.space(4))
        self.place_dot=False
        self.drag_target=None
        button(routebar,'固定ドット一覧',lambda:dots.manager(self))
        button(routebar,'固定ドットを置く',self.place_marker)
        button(routebar,'使用する動作',self.configure_motions)
        button(routebar,'最後の点を削除',self.remove)
        button(routebar,'経路検索',self.search_route,True)
        self.choice=ttk.Combobox(routebar,width=17,state='readonly')
        self.choice.pack(fill='x',pady=ui.space(12,4))
        self.choice.bind('<<ComboboxSelected>>',self.select_candidate)
        ttk.Label(routebar,textvariable=self.estimate,wraplength=165).pack(anchor='w',pady=ui.space(4))
        button(routebar,'動作と生成コード',self.preview_route)
        button(routebar,'候補の走行比較',self.compare_routes)
        button(routebar,'生成して実行',self.generated_run,True)
        self.library(robot,'robot')
        self.library(field,'field')
        ttk.Checkbutton(field,text='配置を直接編集',variable=self.field_edit).pack(anchor='w')
        ttk.Label(field,text='ドラッグで移動・右クリックで回転').pack(anchor='w')
        button(robot,'機体を開く',lambda:self.import_file('robot','wrobot'))
        button(robot,'車体CADを取り込む',self.cad)
        self.collision_view=tk.BooleanVar()
        ttk.Checkbutton(robot,text='衝突形状を表示',variable=self.collision_view,command=self.draw).pack(anchor='w')
        button(robot,'機体寸法',self.dimensions)
        button(robot,'構成・測定条件',self.robot_info)
        button(robot,'機体を書き出す',lambda:self.export_file('robot','wrobot'))
        ttk.Separator(robot).pack(fill='x',pady=ui.space(8))
        button(robot,'補正を開く',lambda:self.import_file('calibration','wcal'))
        button(robot,'試用履歴から選ぶ',self.cal_history)
        button(robot,'補正の比較',self.compare)
        button(robot,'補正を書き出す',lambda:self.export_file('calibration','wcal'))
        ttk.Checkbutton(robot,text='走行時に補正を試用',variable=self.correct).pack(anchor='w',pady=ui.space(8))
        for level in ('senior','junior'):
            path=ROOT/'local-data'/(level+'.wproject')
            if path.exists(): button(field,level.title()+' 2026 機体付き',lambda p=path:self.open_season(p))
        button(field,'フィールドを開く',lambda:self.import_file('field','wfield'))
        button(field,'寸法と開始位置',self.field_settings)
        button(field,'配置をシャッフル',self.shuffle)
        button(field,'シード指定',lambda:self.shuffle(True))
        button(field,'物体モデルを追加',self.add_model)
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
            if not path.is_absolute() or path.parent.resolve()==(ROOT/'examples').resolve() or path.stem=='delivery': raise ValueError
            saved,_,_=read_package(path,'project')
            if saved['id'] in ('demo-project','fork-carry','senior-tool'): raise ValueError
            self.load(path)
        except Exception:
            local=ROOT/'local-data/senior.wproject'
            if restore and not local.exists():
                path=filedialog.askopenfilename(parent=root,title='Seniorのプロジェクトを開く',filetypes=[('WRO Studio','*.wproject')])
                if not path: raise ValueError('Seniorのプロジェクトがありません。リポジトリ版の start.cmd から起動してください。')
                self.load(path)
                self.remember()
            else: self.load(local if restore else ROOT/'examples/demo.wproject')
        self.canvas.bind('<Double-Button-2>',lambda e:self.home())
        self.canvas.bind('<Shift-Button-1>',self.orbit_start)
        self.canvas.bind('<Shift-B1-Motion>',self.orbit)
        self.canvas.bind('<MouseWheel>',self.wheel)
        self.canvas.bind('<Button-3>',self.edit_target)
        self.canvas.bind('<Button-2>',lambda e:setattr(self,'origin',(e.x-self.pan[0],e.y-self.pan[1])))
        self.canvas.bind('<B2-Motion>',self.drag)
        root.bind('<Escape>',lambda e:self.stop.set())
        root.bind('<Control-o>',lambda e:self.open())
        root.bind('<Control-s>',lambda e:self.save())
        root.bind('<Home>',lambda e:self.home())
        self.canvas.bind('<Button-1>',self.add)
        self.canvas.bind('<B1-Motion>',self.move_target)
        self.canvas.bind('<ButtonRelease-1>',self.drop)
        self.root.bind('<Key-r>',lambda e:self.rotate_view())
        ttk.Button(bar,text='全体',width=5,command=self.home).pack(side='right')
        ttk.Button(bar,text='90°',width=5,command=self.rotate_view).pack(side='right')
        self.canvas.bind('<Configure>',self.draw)
        root.protocol('WM_DELETE_WINDOW',self.close)
        self.poll_id=root.after(20,self.poll)
        def cancel_poll(event):
            if event.widget is root and self.poll_id:
                root.after_cancel(self.poll_id)
                self.poll_id=None
        root.bind('<Destroy>',cancel_poll,add='+')

    def close_details(self):
        if self.detail_panel is not None and self.detail_panel.winfo_exists(): self.detail_panel.destroy()
        self.detail_panel=None

    def open_details(self,title):
        self.close_details()
        panel=ttk.Frame(self.panelbox,padding=ui.space(8))
        self.detail_panel=panel
        panel.pack(fill='x',before=self.panels[self.mode.get()])
        header=ttk.Frame(panel)
        header.pack(fill='x')
        ttk.Label(header,text=title,wraplength=180,font=ui.SECTION).pack(side='left')
        ttk.Button(header,text='閉じる',command=self.close_details).pack(side='right')
        self.options.yview_moveto(0)
        return panel

    def switch(self):
        self.close_details()
        for panel in self.panels.values(): panel.pack_forget()
        self.panels[self.mode.get()].pack()
        self.options.yview_moveto(0)
        self.place_dot=False
        self.drag_target=None
        self.moving_item=None
        self.field_edit.set(False)
        preview=self.mode.get()=='機体'
        if preview!=self.preview_active:
            self.preview_active=preview
            if preview:
                self.previous_camera=self.zoom,self.pan,self.angle,self.tilt,self.view.get()
                self.zoom,self.pan,self.angle,self.tilt=1.25,(0,0),-.55,.83
                self.view.set(True)
            else:
                self.zoom,self.pan,self.angle,self.tilt,view=self.previous_camera
                self.view.set(view)
        self.edit.set(self.mode.get()=='経路')
        if hasattr(self,'world'): self.draw()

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

    def open_code(self):
        import subprocess
        from environment import editor
        exe=editor()
        if not exe: return self.status.set('VS Code が見つかりません。インストールとPATHを確認してください')
        if not self.folder.is_dir(): return self.status.set('制御フォルダーを選んでください')
        project=self.folder.parent if self.folder.name.lower()=='include' else self.folder
        program=self.folder/'program.h'
        try:
            subprocess.Popen([str(exe),'--new-window',str(project)]+([str(program)] if program.is_file() else []))
        except OSError as e: self.status.set('起動できません '+str(e))

    def library(self,parent,key):
        ext='.w'+key
        files=sorted((ROOT/'local-data').glob('*'+ext))
        if key=='robot': files.insert(0,ROOT/'examples/wro-sample.wrobot')
        labels=[('WRO 2輪・4センサー' if p.stem=='wro-sample' else
                 'BLB 2026 原寸CAD' if p.stem=='season-original-mm' else
                 'Blaze Logic Berry 2026' if p.stem=='season' else
                 p.stem.title()+' 2026' if p.stem in ('senior','junior') else p.stem) for p in files]
        picker=ttk.Combobox(parent,values=labels,state='readonly',width=20)
        picker.set('登録機体を選択' if key=='robot' else 'コースだけを選択')
        picker.pack(fill='x',pady=ui.space(4))
        def select(event):
            if self.running: return
            self.import_file(key,ext,files[picker.current()])
        picker.bind('<<ComboboxSelected>>',select)

    def import_file(self,key,ext,path=None):
        if self.running: return
        path = path or filedialog.askopenfilename(filetypes=[(ext,'*.'+ext)])
        if not path: return
        try:
            if Path(path).suffix=='.wproject':
                project,files,_=read_package(path,'project')
                data=files[project[key]['path']]
            else: data=Path(path).read_bytes()
            m,a=replace_asset(self.m,self.assets,key,data)
            if key in ('robot','field') and 'calibration' in m:
                ref=m.pop('calibration')['path']
                a.pop(ref,None)
                m['assets']=[item for item in m['assets'] if item['path']!=ref]
            if key=='field' and m['field']['id']!=self.m['field']['id']:
                if m['targets'] and not messagebox.askokcancel('経路点の初期化','別のフィールドに切り替えるため、現在の経路点を外します。'):
                    return
                m['targets']=[]
                m.pop('fixedPoints',None)
                m['seed']=read_package(BytesIO(a[m['field']['path']]))[0]['shuffle']['seed']
            if key=='robot' and any('arm' in t for t in m['targets']):
                if not messagebox.askokcancel('機体の変更','別の機体で誤った指令を出さないよう、経路点のアーム指定を外します。'):
                    return
                for target in m['targets']: target.pop('arm',None)
            self.install(m,a)
        except Exception as e: messagebox.showerror('取込失敗',str(e)[:400])

    def cal_history(self):
        if self.running: return
        try:
            folder=ROOT/'local-data/calibration-history'
            rows=[]
            for path in sorted(folder.glob('*.wcal'),key=lambda p:p.stat().st_mtime,reverse=True):
                cal=read_package(path,'calibration')[0]
                if cal['robotId']==self.world.robot['id']:
                    rows.append((path,cal))
            if not rows: return messagebox.showinfo('試用履歴','この機体の試用履歴はありません')
            labels=[f"{i}　{c['name']}　版{c['revision']}　機体版{c['robotRevision']}" for i,(_,c) in enumerate(rows,1)]
            popup=tk.Toplevel(self.root)
            popup.title('試用履歴')
            listing=tk.Listbox(popup,width=56,height=12)
            listing.pack(fill='both',expand=True)
            listing.insert('end',*labels)
            def apply():
                if not listing.curselection() or self.running: return
                path=rows[listing.curselection()[0]][0]
                try:
                    self.install(*replace_asset(self.m,self.assets,'calibration',path.read_bytes()))
                    popup.destroy()
                except Exception as e: messagebox.showerror('復元失敗',str(e)[:300])
            ttk.Button(popup,text='この版を読み込む',command=apply).pack(fill='x')
        except Exception as e: messagebox.showerror('履歴の読込失敗',str(e)[:300])

    def robot_info(self):
        data=dict(self.world.robot)
        data['CAD寸法の根拠']=self.fit
        data['部品別の外寸と中心差_mm']=self.bounds_report
        data['補正']=self.cal
        self.show_text('機体構成・単位と出典',json.dumps(data,ensure_ascii=False,indent=2))

    def dimensions(self):
        r=self.world.robot
        messagebox.showinfo('機体寸法','包絡寸法 %.1f × %.1f mm\nトレッド %.1f mm\n車輪径 %.1f / %.1f mm\nラインセンサー %d 個・サーボ %d 個' %
            (2*self.world.extent[0],2*self.world.extent[1],self.world.track,
             *(w['diameter_mm']['value'] for w in r['wheels']),len(r['lineSensors']),len(r['servos'])))

    def cad(self):
        if self.running: return
        path=filedialog.askopenfilename(filetypes=[('車体CAD','*.glb *.stl *.step *.stp *.obj *.io')])
        if not path: return
        try:
            ext=Path(path).suffix[1:].lower()
            scale=1
            if ext=='stl':
                scale=simpledialog.askfloat('STL単位','1単位あたりのmm',initialvalue=1,minvalue=.000001)
                if scale is None: return
            self.running=True
            self.stop.clear()
            self.status.set('CADを解析中')
            def work():
                try:
                    parts=[]
                    if Path(path).stat().st_size>64*1024**2: raise ValueError('CADは64 MiB以下にしてください')
                    raw=Path(path).read_bytes()
                    mesh=load_mesh(raw,ext,scale,parts)
                    self.events.put(((mesh,parts,sha256(raw).hexdigest()),'cad'))
                except Exception as e:
                    self.events.put((e,'cad'))
            threading.Thread(target=work).start()
        except Exception as e:
            self.running=False
            messagebox.showerror('CAD読込失敗',str(e)[:400])

    def finish_cad(self,result):
        try:
            if isinstance(result,Exception): raise result
            mesh,parts,digest=result
            dims=np.ptp(mesh,axis=(0,1))
            if not messagebox.askokcancel('車体寸法','%.2f × %.2f × %.2f mm\n車体中心に合わせて外接箱を接触形状に使用します。質量と車輪・関節位置は維持します。'%tuple(dims)): return
            r,assets,_=read_package(BytesIO(self.assets[self.m['robot']['path']]),'robot')
            base=next(p for p in r['parts'] if p['id'] not in {s['partId'] for s in r['servos']})
            from uuid import uuid4
            name='visual/'+uuid4().hex+'.glb'
            report=name+'.json'
            assets[report]=json.dumps(dict(cadSha256=digest,solids=parts)).encode()
            r['assets'].append(dict(path=report,sha256=sha256(assets[report]).hexdigest()))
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

    def shuffle(self,explicit=False):
        if self.running: return
        import secrets
        seed = secrets.randbelow(2**31) if not explicit else simpledialog.askinteger('配置','シード',minvalue=0,maxvalue=2147483647,initialvalue=self.m['seed'])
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

    def add_model(self):
        if self.running: return
        if self.world.field.get('profile'):
            return self.status.set('公式構成を保護しています。合成フィールドで追加してください')
        path=filedialog.askopenfilename(filetypes=[('物体モデル','*.glb *.stl *.step *.stp *.obj *.io')])
        if not path: return
        try:
            file=Path(path)
            if file.stat().st_size>64*1024**2: raise ValueError('モデルは64 MiB以下にしてください')
            tri=load_mesh(file.read_bytes(),file.suffix[1:].lower())
            dims=np.ptp(tri,axis=(0,1))
            values=simpledialog.askstring('物体の配置','寸法 %.1f × %.1f × %.1f mm（箱で接触）\n中心 X Y（mm） 質量（kg） 摩擦係数'%tuple(dims),
                initialvalue=' '.join(str(v/2) for v in self.world.field['size_mm'])+' 0.1 0.5')
            if not values: return
            x,y,mass,friction=map(float,values.split())
            self.install_model(tri,x,y,mass,friction)
        except Exception as e: messagebox.showerror('物体の取込失敗',str(e)[:300])

    def install_model(self,tri,x,y,mass,friction):
        from uuid import uuid4
        field=deepcopy(self.world.field)
        if field.get('profile') or not all(map(isfinite,(x,y,mass,friction))) or mass<=0 or friction<0:
            raise ValueError('追加先・質量・摩擦を確認してください')
        dims=np.ptp(tri,axis=(0,1)).tolist()
        key='model-'+uuid4().hex[:12]
        data=visual_glb(tri)
        name=key+'.glb'
        def param(value):
            return dict(value=value,status='estimated',evidence='モデル追加時の入力',uncertainty=None)
        obj=dict(id=key,pose=[x,y,dims[2]/2,0,0,0],dynamic=True,shape=dict(kind='box',size_mm=dims),
                 visual=name,mass_kg=param(mass),friction=param(friction))
        field['objects'].append(obj)
        field=layout(self.world.robot,field)
        field['revision']+=1
        _,files,_=read_package(BytesIO(self.assets[self.m['field']['path']]),'field')
        field['assets'].append(dict(path=name,sha256=sha256(data).hexdigest()))
        files[name]=data
        self.install(*replace_asset(self.m,self.assets,'field',encode_package(field,files)))
        self.status.set('物体モデルを追加しました。別名保存で保持できます')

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

    def show_score(self):
        if self.running: return self.status.set('走行終了後に採点できます')
        w=self.world
        if w.field.get('profile') in ('senior-2026','junior-2026'):
            from competition import score_sheet
            scores=score_sheet(w.field,w.scene)
            names=dict(visitors='来場者',red='赤い塔',yellow='黄色い塔',artefacts='展示物',dirt='石畳の清掃',parrot='オウム',
                       rectangular='角ごて',masonry='左官ごて',bowl='セメント容器',
                       mosaic='モザイク',cement='セメント',barriers='バリア',total='合計')
            rows=[f'{names[k]}　{v} 点' for k,v in scores.items()]
            rows.append('位置と接触からの暫定判定です。破損と失格は判定しません。')
        else:
            score=w.score()
            rows=['採点規則がありません' if score is None else f'合計　{score:g} 点']
        messagebox.showinfo('現在の暫定得点','\n'.join(rows))

    def compare_runs(self):
        from metrics import compare
        try:
            runs=[]
            for title in ('基準の走行を選択','比較する走行を選択'):
                path=filedialog.askopenfilename(title=title,filetypes=[('走行記録','*.wrun')])
                if not path: return
                runs.append(read_package(path,'run'))
            result=compare(*runs)
            messagebox.showinfo('走行比較','共通観測点 %(n)d 件\n位置RMSE %(rmse_mm).2f mm\n95パーセンタイル %(p95_mm).2f mm\n最大 %(max_mm).2f mm\n最大横ずれ %(lateral_mm).2f mm\n最終観測点差 %(endpoint_mm).2f mm\n角度差 %(endpoint_rad).4f rad\n時間差 %(time_error_s).3f 秒\n最大加速差 %(accel_delta).1f mm/s²・最大減速差 %(brake_delta).1f mm/s²\n終点方向の行き過ぎ差 %(overshoot_delta).1f mm'%result)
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
            if name.startswith('item') and obj.get('visual'):
                path=obj['visual']
                visuals[name]=load_mesh(files[path],path.rsplit('.',1)[-1].lower())
            if shape['kind']=='hull':
                path=shape.get('mesh')
                if not path or path not in files: raise ValueError('凸包用の資産が必要です')
                meshes[name]=load_mesh(files[path],path.rsplit('.',1)[-1].lower())
                visuals.setdefault(name,meshes[name])
            elif shape['kind']=='cylinder' and name not in visuals:
                import trimesh
                d,_,hmm=shape['size_mm']
                visuals[name]=trimesh.creation.cylinder(radius=d/2,height=hmm,sections=16).triangles
        from cad import compare_bounds
        report={}
        aliases={}
        for part in r['parts']:
            name=names[part['id']]
            if name not in visuals: continue
            shape=part['shape']
            kind=shape['kind']
            if kind=='box':
                aliases[name]='collision_'+name
            elif kind=='cylinder':
                aliases[name]='wheel_collision_'+name
            else:
                import trimesh
                alias='collision_'+name
                visuals[alias]=trimesh.convex.convex_hull(meshes[name].reshape(-1,3)).triangles
                aliases[name]=alias
            report[part['id']]=compare_bounds(visuals[name],shape)
        world = World(r,f,sample,meshes)
        if f.get('profile')=='senior-2026' and 'frame.stl' in assets:
            visuals['official_frame']=load_mesh(assets['frame.stl'],'stl')
        fit=json.loads(robot_assets['fit.json']) if r['id']=='blb-season-2026' and 'fit.json' in robot_assets else None
        if fit is not None and not isinstance(fit,dict): raise ValueError('CADの寸法情報が不正です')
        if self.dot_directory is not None:
            try:
                points=dots.load_profile(self.dot_directory,f)
            except FileNotFoundError:
                points=m.get('fixedPoints')
                if points is None:
                    from line_network import known_network
                    network=known_network(f)
                    if network: points=[dict(q,id='line-'+q['id']) for q in network['points']]
                if points is not None: dots.save_profile(self.dot_directory,f,points)
            if points is not None: dots.bind_points(m,points)
        self.close_details()
        self.m,self.assets,self.world,self.photo = m,a,world,photo
        world.seed=m['seed']
        self.cal = cal
        self.fit=fit
        self.bounds_report,self.collision_names=report,aliases
        self.correct.set(False)
        self.visuals=visuals
        self.frame_parts=None
        if 'official_frame' in visuals:
            idx=next((i for i,o in enumerate(f['objects']) if o.get('role')=='frame'),None)
            if idx is not None:
                scene=world.scene
                ids=[i for i,n in enumerate(scene.drawnames) if not n.startswith(f'item{idx}v')]
                names=tuple(scene.drawnames[i] for i in ids)+('official_frame',)
                sizes=np.vstack((scene.sizes[ids],np.ones(3)))
                self.frame_parts=(names,np.array(ids),sizes,np.array(f['objects'][idx]['pose'][:3]))
        self.mat = width,height,data
        if f.get('profile') and (width,height)==(2362,1143):
            display=ROOT/'local-data'/('display-'+sha256(data).hexdigest()+'.png')
            if display.is_file():
                from PIL import Image
                try:
                    with Image.open(display) as high:
                        if high.format=='PNG' and high.size==(4724,2286):
                            self.mat=(*high.size,high.convert('RGB').tobytes())
                except OSError: pass
        try:
            from viewport import Renderer
            if self.renderer is None: self.renderer=Renderer()
            self.renderer.load(self.mat,self.visuals,world.scene)
            self.render_info=f'センサー {width}×{height} / 表示 {self.mat[0]}×{self.mat[1]} / 異方性 {self.renderer.texture.anisotropy:g}倍'
        except Exception as e:
            self.renderer=None
            self.mat=width,height,data
            self.render_error=str(e)
            self.render_info='簡易描画 '+self.render_error
        self.frame_size=None
        self.cached = None
        self.invalidate()
        self.program.set(first_run.LABEL if m['id']=='demo-project' or r['id']=='wro-sample-2wd' else 'MOTION program.h')
        self.title.set('合成デモ' if m['id']=='demo-project' and m['name']=='合成デモ project' else m['name'])
        self.details.set(f"機体\n{r['name']}\n\nフィールド\n{f['name']}\n{w:g} × {h:g} mm")
        if self.fit: self.details.set(self.details.get()+'\nCADと衝突寸法は未整合')
        if self.preview_active: self.zoom=1.25
        self.view.set(self.preview_active or m['view']=='3d')
        self.reset()

    def open_season(self,path):
        if self.running: return
        try:
            self.load(path)
            self.remember()
            self.home()
        except Exception as e: messagebox.showerror('読込失敗',str(e)[:300])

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

    def select_archive(self):
        if self.running: return
        path=filedialog.askopenfilename(initialdir=ROOT/'references/test-robot/source',filetypes=[('MOTION 参考ソース','*.zip')])
        if path:
            try:
                snapshot(Path(path))
                self.folder=Path(path)
                self.status.set('参考ZIP　実行は line(100,50)　720カウント/回転・60mm設定')
            except Exception as e: messagebox.showerror('対応するソースがありません',str(e))

    def external_run(self):
        if self.running: return
        path=filedialog.askopenfilename(title='runRobot() 定義' if self.folder.is_file() else 'MyProgram 定義',
                                        filetypes=[('C++','*.cpp *.h *.hpp')])
        if path: self.run(Path(path),external=True)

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
        points=self.world.score()
        self.status.set('仮想制御　待機中' + ('　採点は終了時' if points is not None else ''))
        self.draw()

    def state(self):
        w = self.world
        w.scene.sync_boxes(w)
        return w.x,w.y,w.yaw,w.seq,tuple(w.boxes),w.scene.shapes()

    def compare_routes(self):
        if self.folder.is_file():
            self.status.set('生成コードには現行MOTIONの制御フォルダーが必要です')
            return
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
                f'{len(inputs)}件の候補と制御コードをPC権限でビルド・仮想走行しますか？',detail=f'{self.folder}\n{info}'):
            return
        self.trusted.update(keys)
        self.running=True
        self.stop.clear()
        self.status.set('候補を合成設定で試験中')
        def work():
            try:
                results=evaluate(self.folder,self.world,self.m['targets'],inputs,self.stop)
                self.events.put((results,'comparison'))
            except Exception as e: self.events.put((self.state(),str(e)))
        threading.Thread(target=work).start()

    def select_candidate(self,event=None):
        idx=self.choice.current()
        if idx<0: return
        self.commands=self.results[idx]
        self.program.set('検索した経路')
        if self.ranked: self.status.set(self.ranked[idx][4])
        label=self.commands[0].get('approach','補償試走')+' ' if self.commands[0].get('compensated') else ''
        if any(c.get('percent')==10 for c in self.commands): label+='最大10%・試用 '
        self.estimate.set(label+'予測 %.2f 秒（未校正）' % sum(c['seconds'] for c in self.commands))
        self.draw()

    def invalidate(self):
        if hasattr(self,'m'):
            targets=self.m['targets']
            for t in targets:
                if 'delivery' in t and (t is not targets[-1] or t['delivery']['id'] not in {g.get('pushId') for g in targets}):
                    t.pop('delivery')
        self.ranked=[]
        self.results=[]
        if self.program.get()=='検索した経路': self.program.set('検索した経路（未選択）')
        self.choice.set('')
        self.choice.configure(values=[])
        self.commands = []
        self.estimate.set('')

    def orbit_start(self,event):
        self.orbit_origin=event.x,event.y,self.angle,self.tilt
        return 'break'

    def orbit(self,event):
        if self.view.get() and self.renderer and hasattr(self,'orbit_origin'):
            x,y,a,t=self.orbit_origin
            self.angle=a+(event.x-x)*.008
            self.tilt=max(.05,min(1.29,t+(event.y-y)*.007))
            self.draw()
        return 'break'

    def rotate_view(self):
        if not self.renderer: return self.status.set('回転にはOpenGLが必要です')
        if self.view.get(): self.angle+=radians(90)
        else: self.flat_angle+=radians(90)
        self.draw()

    def home(self):
        self.flat_angle=0
        self.angle,self.tilt=0,.76
        self.zoom,self.pan=1,(0,0)
        self.draw()

    def wheel(self,event):
        factor=1.2 if event.delta>0 else 1/1.2
        z=min(8 if self.renderer else 2.5,max(.5,self.zoom*factor))
        ratio=z/self.zoom
        dx=event.x-self.canvas.winfo_width()/2
        dy=event.y-self.canvas.winfo_height()/2
        self.pan=(dx+(self.pan[0]-dx)*ratio,dy+(self.pan[1]-dy)*ratio)
        self.zoom=z
        self.draw()

    def drag(self,event):
        self.pan=event.x-self.origin[0],event.y-self.origin[1]
        self.draw()

    def picked_pose(self,event):
        field=self.world.field
        poses=[field['startPose']]+[o['pose'] for o in field['objects']]
        def dist(i):
            x,y=self.project_point(*poses[i][:2])
            return (x-event.x)**2+(y-event.y)**2
        i=min(range(len(poses)),key=dist)
        return i if dist(i)<28**2 else None

    def change_pose(self,i,xy=None,angle=None):
        if self.running or i is None: return
        f=deepcopy(self.world.field)
        pose=f['startPose'] if i==0 else f['objects'][i-1]['pose']
        if xy is not None: pose[:2]=xy
        if angle is not None: pose[5]=radians(angle)
        self.commit_field(f)

    def drop(self,event):
        self.drag_target=None
        if self.moving_item is not None:
            i,self.moving_item=self.moving_item,None
            self.canvas.delete('drag')
            xy=self.coordinate(event)
            if xy and self.field_edit.get(): self.change_pose(i,xy=xy)

    def edit_target(self,event):
        if self.field_edit.get() and not self.running:
            i=self.picked_pose(event)
            if i is None: return
            angle=simpledialog.askfloat('配置','向き（度・反時計回り）',minvalue=-360,maxvalue=360)
            if angle is not None: self.change_pose(i,angle=angle)
            return
        if self.mode.get()!='経路' or self.running or not self.m['targets']: return
        def distance(t):
            x,y=self.project_point(*t['xy_mm'])
            return (x-event.x)**2+(y-event.y)**2
        target=min(self.m['targets'],key=distance)
        if distance(target)>900: return
        menu=tk.Menu(self.root,tearoff=False)
        def change(mode):
            target.pop('pushId',None)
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
        def push(key):
            target.update(mode='straight',pushId=key)
            self.invalidate()
            self.draw()
        movable=[o for o in self.world.field['objects'] if o['dynamic']]
        if movable:
            options=tk.Menu(menu,tearoff=False)
            for obj in sorted(movable,key=lambda o:sum((x-y)**2 for x,y in zip(o['pose'],target['xy_mm']))):
                label='%s  (%d, %d)'%(obj['id'],*obj['pose'][:2])
                options.add_command(label=label,command=lambda key=obj['id']:push(key))
            menu.add_cascade(label='前進で押す物体',menu=options)
        def arm():
            raw=simpledialog.askstring('到着後のアーム動作','チャンネル パルス幅(μs) 待機(ms) 例 1 1500 700')
            if raw is None: return
            try:
                ch,pulse,ms=map(int,raw.split())
                if not (1<=ch<=min(4,len(self.world.robot['servos'])) and 1000<=pulse<=2000 and 40<=ms<=5000):
                    raise ValueError
            except ValueError: return messagebox.showerror('入力エラー','搭載チャンネル、1000～2000 μs、40～5000 msを指定してください')
            target['arm']=[ch,pulse,ms]
            self.invalidate()
            self.draw()
        if self.world.robot['servos']:
            menu.add_command(label='到着後にアームを動かす',command=arm)
            menu.add_command(label='アーム指定を外す',command=lambda:(target.pop('arm',None),self.invalidate(),self.draw()))
        def delivery():
            obj=next((t['pushId'] for t in reversed(self.m['targets']) if t.get('pushId')),None)
            if not obj: return messagebox.showinfo('搬送先','先に前進で押す物体を指定してください')
            raw=simpledialog.askstring('搬送後の判定',f'{obj} 中心の目標 X Y 許容半径（mm）')
            if raw is None: return
            try:
                x,y,r=map(float,raw.split())
                w,h=self.world.field['size_mm']
                if not (0<=x<=w and 0<=y<=h and 0<r<=500): raise ValueError
            except ValueError: return messagebox.showerror('入力エラー','場内の座標と500 mm以下の正の半径を指定してください')
            target['delivery']=dict(id=obj,xy=[x,y],radius=r)
            self.invalidate()
            self.draw()
        if target is self.m['targets'][-1]:
            menu.add_command(label='搬送物の位置で判定',command=delivery)
        menu.add_command(label='車体の位置で判定',command=lambda:(target.pop('delivery',None),self.invalidate(),self.draw()))
        menu.add_command(label='停止点にする' if not target['stop'] else '前進で通過する',
                         command=lambda:(target.update(stop=not target['stop']),self.invalidate(),self.draw()))
        menu.add_command(label='向きの指定',command=heading)
        menu.add_command(label='向きを自由にする',command=lambda:(target.update(yaw_rad=None),self.invalidate(),self.draw()))
        def reorder(delta):
            targets=self.m['targets']
            index=targets.index(target)
            if 0<=index+delta<len(targets):
                targets.insert(index+delta,targets.pop(index))
                self.invalidate()
                self.draw()
        menu.add_command(label='一つ前へ',command=lambda:reorder(-1))
        menu.add_command(label='一つ後ろへ',command=lambda:reorder(1))
        menu.add_command(label='固定ドットとして登録',command=lambda:dots.marker(self,*target['xy_mm']))
        menu.add_command(label='この点を削除',command=lambda:(self.m['targets'].remove(target),self.invalidate(),self.draw()))
        menu.tk_popup(event.x_root,event.y_root)

    def preview_route(self):
        if not self.commands: return self.status.set('経路検索後に候補を選択してください')
        from route import cpp
        report=self.ranked[self.choice.current()][4] if self.ranked else self.estimate.get()
        self.show_text('候補の動作と生成コード（読み取り専用）',report+'\n\n'+cpp(self.commands))

    def place_marker(self):
        self.place_dot=True
        self.edit.set(True)
        self.status.set('固定ドットを置く場所をクリック')

    def coordinate(self,event):
        w,h = self.world.field['size_mm']
        x = w/2+(event.x-self.canvas.winfo_width()/2-self.pan[0])/self.scale
        y = h/2-(event.y-self.canvas.winfo_height()/2-self.pan[1])/self.scale/(.72 if self.view.get() else 1)
        if self.renderer:
            v=self.camera
            pixel=[event.x*2/self.canvas.winfo_width()-1,1-event.y*2/self.canvas.winfo_height()]
            x,y=map(float,np.linalg.solve(v[:2,:2],pixel-v[:2,3]))
        if 0<=x<=w and 0<=y<=h:
            return [x,y]

    def add(self,event):
        if self.field_edit.get() and not self.running:
            self.moving_item=self.picked_pose(event)
            return
        if not self.edit.get() or self.running: return
        xy=self.coordinate(event)
        if not xy: return
        if self.place_dot:
            self.place_dot=False
            try: return dots.marker(self,*xy)
            except (OSError,ValueError) as e: return self.status.set('固定ドットの保存失敗：'+str(e))
        self.drag_target=dots.nearest(self,event.x,event.y,self.m['targets'],lambda t:t['xy_mm'])
        if self.drag_target is None: dots.target_at(self,*xy,dots.snap(self,event))

    def move_target(self,event):
        if self.moving_item is not None and not self.running:
            self.canvas.delete('drag')
            x,y=event.x,event.y
            self.canvas.create_oval(x-12,y-12,x+12,y+12,outline='#096854',width=3,tags='drag')
            return
        if self.drag_target is None or not self.edit.get() or self.running: return
        xy=self.coordinate(event)
        if not xy: return
        p=dots.snap(self,event)
        t=self.drag_target
        t.pop('pointId',None)
        t['xy_mm']=xy
        if p: t.update(pointId=p['id'],xy_mm=[p['x'],p['y']])
        self.invalidate()
        self.draw()

    def remove(self):
        if not self.running and self.m['targets']:
            self.m['targets'].pop()
            self.invalidate()
            self.draw()

    def configure_motions(self):
        if self.running: return
        from route import MOTIONS
        dialog=self.open_details('使用する動作')
        enabled=self.m.get('motions',MOTIONS)
        options={key:tk.BooleanVar(value=key in enabled) for key in MOTIONS}
        for key,label in MOTIONS.items():
            ttk.Checkbutton(dialog,text=f'{label}　{key}',variable=options[key]).pack(anchor='w',padx=ui.space(16),pady=ui.space(4))
        def apply():
            motions=[key for key,option in options.items() if option.get()]
            if not motions: return messagebox.showerror('設定','1つ以上選んでください',parent=dialog)
            self.m['motions']=motions
            self.close_details()
            self.invalidate()
            self.draw()
        ttk.Button(dialog,text='適用',command=apply).pack(fill='x',padx=ui.space(8),pady=ui.space(8))

    def search_route(self):
        if self.running: return
        if not self.m['targets']: return self.status.set('コース上で目標をクリックしてください')
        self.invalidate()
        self.reset()
        self.stop.clear()
        self.running = True
        self.status.set('経路検索中')
        def work():
            try:
                started=time.perf_counter()
                result = candidates(self.world.robot,self.world.field,self.m['targets'],self.stop,self.world.reflectance,self.m.get('motions'))
                self.search_seconds=time.perf_counter()-started
                self.events.put((result,'route'))
            except Exception as e:
                self.events.put((self.state(),str(e) or '検索失敗'))
        threading.Thread(target=work).start()

    def generated_run(self):
        if self.folder.is_file():
            self.status.set('生成コードには現行MOTIONの制御フォルダーが必要です')
            return
        if self.running: return
        if self.choice.current()<0 or not self.results or self.commands is not self.results[self.choice.current()]:
            self.status.set('経路検索後に実行候補を選んでください')
            return
        if self.ranked and self.ranked[self.choice.current()][0]:
            self.status.set('試験不成立の候補です')
            return
        if self.commands and self.commands[0].get('compensated') and not self.ranked:
            self.status.set('補償候補は先に「候補の走行比較」で確認してください')
            return
        if not self.commands:
            self.status.set('先に経路を検索してください')
            return
        try:
            path = generate(self.commands)
            self.run(path)
        except Exception as e: messagebox.showerror('生成失敗',str(e))

    def show_text(self,title,body):
        window=self.open_details(title)
        box=tk.Text(window,width=32,height=14,wrap='char')
        box.pack(fill='both',expand=True)
        box.insert('1.0',body)
        box.configure(state='disabled')
        def copy():
            self.root.clipboard_clear()
            self.root.clipboard_append(body)
            self.status.set('コピーしました')
        ttk.Button(window,text='コピー',command=copy).pack(fill='x')

    def show_log(self):
        if not self.diagnostic: return self.status.set('実行ログはまだありません')
        self.show_text('実行ログ（このPCのみ）',json.dumps(self.diagnostic,ensure_ascii=False,indent=2))

    def run_selected(self):
        if self.running: return
        choice=self.program.get()
        if choice.startswith('検索した経路'): return self.generated_run()
        if choice=='外部C++': return self.external_run()
        if choice==first_run.LABEL:
            if self.correct.get(): return self.status.set('サンプルでは補正を解除してください')
            self.reset()
            self.begin_run(first_run.DIGEST,None,False,first_run.LABEL,None,True)
            return
        self.run()

    def run(self,path=None,external=False):
        if self.running: return
        program = path.read_bytes() if path else None
        try: digest,files = snapshot(self.folder,program)
        except Exception as e:
            messagebox.showerror('制御コードを確認してください',str(e))
            return
        if len(self.world.sensors)!=4 and not self.folder.is_file():
            self.status.set('現行MOTIONはライン4chが必要です。2chは参考ZIPを選択してください')
            return
        label=path or ('ZIP内drive.cpp と試験用 line(100,50)・60mm/720カウント' if self.folder.is_file() else self.folder/'program.h')
        key = (self.m['id'],str(self.folder),digest)
        if key not in self.trusted and not messagebox.askyesno('信頼の確認',
                f'{Path(label).name} と制御コードをPC権限でビルド・実行しますか？',
                detail=f'{self.folder}\n{label}\nSHA-256 {digest}\n合成設定のみ。実機への書き込みはありません。'):
            return
        self.trusted.add(key)
        self.program.set('外部C++' if external else '検索した経路' if program else 'MOTION program.h')
        self.reset()
        try:
            source = files.get('program.h',files.get('selected.h'))
            if self.correct.get():
                if not self.cal: raise ValueError('補正ファイルを選択してください')
                self.world.calibrate(self.cal,digest)
                conditions='\n'.join(f'{k} = {v}' for k,v in self.cal['conditions'].items())
                if not messagebox.askyesno('補正の測定条件',conditions+'\n荷重などの条件が一致し、補正を試用しますか？'):
                    self.world.calibrate()
                    return
                from records import remember_calibration
                remember_calibration(ROOT/'local-data/calibration-history',self.assets[self.m['calibration']['path']])
            if program and not external:
                self.m,self.assets = replace_asset(self.m,self.assets,'source',source)
        except Exception as e:
            messagebox.showerror('実行準備失敗',str(e))
            return
        self.begin_run(digest,program,external,label,source,False)

    def begin_run(self,digest,program,external,label,source,sample):
        self.stop.clear()
        self.running = True
        from collections import deque
        self.world.diagnostics=deque(maxlen=512)
        self.diagnostic=dict(project=self.m['id'],robot=self.world.robot['id'],field=self.world.field['id'],
            start=self.world.field['startPose'],calibration=self.correct.get(),compiler=str(environment.compiler()),
            target=str(label),digest=digest,source=source.decode('utf8','replace') if program and not external else None,
            track=self.world.track,scale=self.world.scale,step_s=self.world.dt,seed=self.m['seed'],
            virtualSettings=first_run.LABEL if sample else 'runner.cpp 170 mm / 0.463759 mm per count' if not self.folder.is_file() else '旧ZIP',
            columns='入力 seq,mm,deg,deg/s,左右速度,左右カウント,ADC4ch / 応答 seq,左右PWM,サーボch,us,区間,完了,異常')
        self.status.set('準備中　'+first_run.LABEL if sample else 'ビルド中　'+Path(label).name)
        # 候補比較で作った循環参照を走行中にまとめて回収しない。
        import gc
        gc.collect()
        cal_id = self.cal['id'] if self.correct.get() else None
        threading.Thread(target=self.worker,args=(digest,program,cal_id,external,sample)).start()

    def worker(self,digest,program,cal_id=None,external=False,sample=False):
        final_pose=None
        self.frame_presented=threading.Event()
        p=None
        try:
            process=first_run.launch_sample(self.stop) if sample else launch(self.folder,digest,self.stop,True,program)
            with process as p, playback_timer():
                start = time.perf_counter()
                frame_ms=8
                while not self.world.tick(p):
                    # 物理は1 ms刻みを維持し、描画には最新の完了状態を渡す。
                    if self.world.seq%frame_ms==0:
                        self.events.put((self.state(),None))
                        delay=start+self.world.seq*.001-time.perf_counter()
                        if delay>0: time.sleep(min(.001*frame_ms,delay))
                final_pose=self.state()
                self.events.put((final_pose,'recording'))
                if p.wait(timeout=1): raise RuntimeError('異常終了')
            # 圧縮と採点の前に最終描画のイベント処理を待つ。UI停止時にも有限待ち。
            self.frame_presented.wait(.1)
            result = '完了'
            if program and not external and self.m['targets']:
                error,angle,failed=assess(self.world,self.m['targets'])
                if 'delivery' in self.m['targets'][-1]:
                    x,y=self.m['targets'][-1]['xy_mm']
                    body=((self.world.x-x)**2+(self.world.y-y)**2)**.5
                    result=('搬送不成立' if failed else '搬送完了')+f' 物体差 {error:.1f} mm・車体差 {body:.2f} mm'
                    if body>5: result+='（車体は5 mm圏外）'
                elif failed:
                    result=f'経路不成立　終点差 {error:.2f} mm・{angle:.2f} 度'
        except Exception as e:
            result = str(e) or '実行失敗'
        if self.world.seq:
            status = 'finished' if result=='完了' or result.startswith('搬送完了') else ('stopped' if self.stop.is_set() else 'error')
            try:
                self.record = run_file(self.world,digest,self.m['seed'],status,cal_id,self.cal['revision'] if cal_id else None,
                                       self.m['targets'][-1] if program and not external and self.m['targets'] else None)
                result += f'  接触 {self.world.collisions} 回'
                score=self.world.score() if status=='finished' else None
                if score is not None: result+=f'  暫定 {score:g} 点'
            except Exception as e:
                result += ' 記録失敗 '+str(e)
        if self.stop.is_set(): result='停止しました'
        elif not (result.startswith('完了') or result.startswith('搬送完了')):
            result=('実行異常　' if p else 'ビルド・準備失敗　')+result
        if sample: result=first_run.LABEL+'　'+result
        self.diagnostic.update(result=result,exitCode=p.poll() if p else None,
            time_ms=self.world.seq,io=list(self.world.diagnostics))
        try:
            folder=ROOT/'.build'/'diagnostics'
            folder.mkdir(parents=True,exist_ok=True)
            (folder/(str(time.time_ns())+'.json')).write_text(json.dumps(self.diagnostic,ensure_ascii=False),encoding='utf8')
        except (OSError,TypeError,ValueError): result+=' ログ保存失敗'
        self.events.put((final_pose or self.state(),result))

    def close(self):
        if self.running:
            self.close_pending = True
            self.stop.set()
        else: self.root.destroy()

    def poll(self):
        if self.choice.instate(['disabled'])!=self.running:
            self.choice.configure(state='disabled' if self.running else 'readonly')
        if self.selector.instate(['disabled'])!=self.running:
            self.selector.configure(state='disabled' if self.running else 'readonly')
        while not self.events.empty():
            pose,msg = self.events.get()
            if msg=='cad':
                self.running=False
                if self.close_pending: return self.close()
                self.status.set('待機中')
                if self.reset_pending:
                    self.reset_pending=False
                    self.reset()
                elif not self.stop.is_set(): self.finish_cad(pose)
                continue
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
                self.show_text('走行比較（合成条件）','\n'.join(k+'　'+r[4] for k,r in zip(labels,pose)))
                continue
            if msg=='route':
                self.running = False
                if self.close_pending: return self.close()
                if self.reset_pending:
                    self.reset_pending=False
                    self.reset()
                    continue
                self.results=pose
                labels=[]
                for i,cs in enumerate(pose):
                    speed=max((c.get('percent',5) for c in cs if c['kind']!='arm'),default=0)
                    labels.append(f'候補{i+1}｜ライン{sum(c["kind"]=="line" for c in cs)}'+(f'｜{speed}%' if speed else ''))
                self.choice.configure(values=labels)
                self.choice.current(0)
                self.select_candidate()
                self.status.set(f'経路探索 {self.search_seconds:.3f} 秒')
                self.draw()
                continue
            if pose is not self.pose:
                self.pose = pose
                self.trail.append(self.pose[:2])
                if msg is None and not self.events.empty():
                    continue
                if self.renderer: self.renderer.pixel_threshold=.1 if msg is None else 0
                self.draw()
            if msg=='recording':
                self.root.after_idle(self.frame_presented.set)
                self.status.set(f'{self.pose[3]/1000:.3f} 秒  走行記録を作成中')
                break
            self.status.set(f'{self.pose[3]/1000:.3f} 秒  '+(msg or '走行中')[:80])
            if msg is None: break
            if msg:
                self.running = False
                if self.close_pending: return self.close()
                if self.reset_pending:
                    self.reset_pending = False
                    self.reset()
                elif len(msg)>80: messagebox.showerror('実行失敗',msg)
        self.poll_id=self.root.after(1 if self.running else 40,self.poll)

    def draw(self,*_):
        canvas = self.canvas
        reuse=False
        if not self.renderer:
            canvas.delete('all')
            self.overlay_key=None
        width,height = canvas.winfo_width(),canvas.winfo_height()
        w,h = self.world.field['size_mm']
        preview=self.preview_active and self.renderer is not None
        if preview:
            w=h=max(300,2.6*max(self.world.extent))
            if self.fit: w=h=max(w,480 if self.fit.get('scale')==[1,1,1] else 310)
        tilted = self.view.get()
        scale = max(.001,min((width-48)/w,(height-60)/h))
        scale *= self.zoom
        self.scale = scale
        cx,cy=width/2+self.pan[0],height/2+self.pan[1]
        def point(x,y,z=0):
            return (cx+(x-w/2)*scale,cy+((h/2-y)*(.72 if tilted else 1)-z*(.69 if tilted else 0))*scale)
        if self.renderer:
            if min(width,height)<2: return
            from viewport import matrix
            v,self.scale=matrix(w,h,width,height,self.zoom,self.pan,self.angle if tilted else self.flat_angle,self.tilt if tilted else 0)
            self.camera=v
            def point(x,y,z=0,v=v):
                return ((v[0,0]*x+v[0,1]*y+v[0,3]+1)*width/2,
                        (1-v[1,0]*x-v[1,1]*y-v[1,2]*z-v[1,3])*height/2)
            shapes=self.pose[5]
            if preview:
                offset=np.array([w/2-self.pose[0],h/2-self.pose[1],0])
                aliases=self.collision_names if self.collision_view.get() else {}
                shapes=[(aliases.get(name,name),pos+offset,rot,size) for name,pos,rot,size in shapes if name in self.world.scene.robot_geoms]
            elif self.frame_parts is not None:
                from scene import Shapes
                names,ids,sizes,center=self.frame_parts
                shapes=Shapes(names,np.vstack((shapes.centers[ids],center)),
                              np.concatenate((shapes.rotations[ids],np.eye(3)[None])),sizes)
            if not self.running: self.renderer.pixel_threshold=0
            started=time.perf_counter()
            data=self.renderer.render((width,height),(w,h),v,shapes,preview)
            from PIL import Image,ImageTk
            rendered=time.perf_counter()
            top,rows=self.renderer.band
            if data is not None:
                left,offset,pw,ph=self.renderer.patch
                frame=Image.frombuffer('RGBA',(pw,ph),data,'raw','RGBA',0,1)
                if (pw,ph)==(width,rows):
                    if self.frame_size==(width,rows):
                        self.texture.paste(frame)
                    else:
                        self.texture=ImageTk.PhotoImage(frame)
                        self.frame_size=width,rows
                else:
                    # 転送用画像を再利用する。端数領域の古い画素は転送しない。
                    patch=getattr(self,'patch_image',None)
                    if patch is None or patch.width()<pw or patch.height()<ph:
                        self.patch_image=patch=ImageTk.PhotoImage('RGBA',size=(width,height))
                    patch.paste(frame)
                    self.root.tk.call(str(self.texture),'copy',str(patch),'-from',0,0,pw,ph,'-to',left,offset-top)
            self.draw_times=(rendered-started,time.perf_counter()-rendered)
            # 走行中の経路・目標は固定。カメラや候補が変われば作り直す。
            key=(str(self.texture),top,v.tobytes(),id(self.commands)) if self.running else None
            reuse=key is not None and key==getattr(self,'overlay_key',None)
            self.overlay_key=key
            if reuse:
                canvas.delete('moving')
            else:
                canvas.delete('all')
                canvas.create_image(0,top,image=self.texture,anchor='nw')
        else:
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
        if preview:
            if not reuse:
                canvas.create_text(18,18,text=self.world.robot['name'],anchor='nw',font=ui.TITLE,fill='#123947')
                canvas.create_text(18,height-22,text='Shift＋ドラッグで回転　ホイールで拡大　中央ボタンで移動',anchor='w',fill='#335465')
                if self.bounds_report:
                    part,b=max(self.bounds_report.items(),key=lambda item:max(item[1]['outside_mm']))
                    def dims(key): return ' × '.join(f'{x:.1f}' for x in b[key])
                    mode='衝突形状' if self.collision_view.get() else '表示形状'
                    message=(f"{mode}　{part}　単位 mm\n表示 {dims('visual_mm')}　衝突 {dims('collision_mm')}"
                             f"\n中心の差 {dims('center_mm')}　最大はみ出し {max(b['outside_mm']):.1f}")
                    if self.fit:
                        message+='　実機との整合は未確認'
                        if self.fit.get('scale')!=[1,1,1]:
                            message+='\n旧版の倍率補正済み表示です。原寸とは異なります。'
                    canvas.create_text(18,53,text=message,anchor='nw',fill='#894315')
            return
        self.project_point=point
        if not reuse:
            for rule in self.world.field['scoreRules']:
                x1,y1,x2,y2=rule['zone_mm']
                canvas.create_rectangle(*point(x1,y1),*point(x2,y2),outline='#45945a',dash=(5,3))
            if self.commands and self.commands[0].get('trialPath'):
                canvas.create_line([point(*xy) for xy in self.commands[0]['trialPath']],fill='#315b96',dash=(6,4),width=2)
            elif self.commands and not self.commands[0].get('approach'):
                points = [point(*self.world.field['startPose'][:2])]+[point(*xy) for c in self.commands for xy in c.get('samples',[(c['x'],c['y'])])]
                canvas.create_line(points,fill='#315b96',dash=(6,4),width=2)
            if self.mode.get()=='経路':
                for dot in self.m.get('fixedPoints',[]):
                    if dot.get('hidden'): continue
                    u,vv=point(dot['x'],dot['y'])
                    canvas.create_oval(u-4,vv-4,u+4,vv+4,fill='#8756bd' if dot['source']=='manual' else '#e4bc31',outline='white')
            labels=[]
            for i,t in enumerate(self.m['targets']):
                if 'delivery' in t:
                    d=t['delivery']
                    canvas.create_text(*point(*d['xy']),text='搬送先 '+d['id'],fill='#a33917')
                u,vv=point(*t['xy_mm'])
                canvas.create_oval(u-4,vv-4,u+4,vv+4,fill='#095b56',outline='white')
                lx=max(8,min(u+8,width-100))
                ly=max(12,min(vv-12,height-12))
                while any(abs(lx-x)<100 and abs(ly-y)<19 for x,y in labels):
                    ly+=20
                    if ly>height-10: ly=10; lx+=101
                labels.append((lx,ly))
                canvas.create_text(lx,ly,anchor='w',text=str(i+1)+(' 通過' if not t['stop'] else '')+{'straight':' 前','reverse':' 後','line':' 線'}.get(t['mode'],'')+(' 押 '+t['pushId'] if t.get('pushId') else '')+(f" 腕{t['arm'][0]}" if 'arm' in t else ''),fill='#095b56')
        if len(self.trail)>1:
            step=max(1,len(self.trail)//300)
            canvas.create_line([point(*v) for v in self.trail[:-1:step]]+[point(*self.trail[-1])],fill='#108e87',width=2,tags='moving')
        x,y,yaw,_,_,shapes = self.pose
        faces = []
        for name,center,rotation,size in ([] if self.renderer else shapes):
            color = ('#e39b47' if name.startswith('item') else '#233343' if name.startswith('wheel')
                     else '#46b4ab' if name.startswith('arm') else '#146f82')
            color=self.world.scene.colors.get(name,color)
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
            canvas.create_oval(px-2,py-2,px+2,py+2,fill='#f9db83',outline='',tags='moving')
        canvas.create_line(*point(x,y,60),*point(x+80*cos(yaw),y+80*sin(yaw),60),
                           arrow='last',width=3,fill='white',tags='moving')


if __name__ == '__main__':
    # Windowsの作業領域に合わせ、タスクバーに操作列が隠れないようにする。
    import sys
    if sys.platform=='win32':
        import ctypes
        try: ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
        except AttributeError: pass
    root = tk.Tk()
    try: Studio(root)
    except Exception as e:
        messagebox.showerror('起動できません',str(e),parent=root)
        root.destroy()
        raise
    if sys.platform=='win32': root.state('zoomed')
    root.mainloop()
