"""固定ドットは座標の参照元。経路点は訪問順と動作を持つ。"""
import design_tokens as ui
import json
from uuid import uuid4
import tkinter as tk
from tkinter import ttk, simpledialog, messagebox, filedialog
from pathlib import Path
from math import isfinite
from threading import Event
from line_network import topology


def validate(points,field,targets):
    w,h=field['size_mm']
    by={}
    if not isinstance(points,list) or len(points)>5000: raise ValueError('固定ドット数が不正です')
    for p in points:
        if (not isinstance(p,dict) or not isinstance(p.get('id'),str) or not p['id']
            or p['id'] in by or not isinstance(p.get('name'),str) or not 1<=len(p['name'])<=100
            or p.get('source') not in ('manual','line','slot') or type(p.get('hidden',False))!=bool
            or not all(type(p.get(k)) in (int,float) and isfinite(p[k]) and 0<=p[k]<=limit for k,limit in [('x',w),('y',h)])):
            raise ValueError('固定ドットの名前、ID、種類、座標を確認してください')
        by[p['id']]=[p['x'],p['y']]
    for target in targets:
        if 'pointId' in target and by.get(target['pointId'])!=target['xy_mm']:
            raise ValueError('固定ドットと経路点が一致しません')


def apply_points(s,points):
    validate(points,s.world.field,[])
    by={p['id']:p for p in points}
    for target in s.m['targets']:
        p=by.get(target.get('pointId'))
        if p: target['xy_mm']=[p['x'],p['y']]
        else: target.pop('pointId',None)
    s.m['fixedPoints']=points
    s.invalidate()
    s.draw()


def target_at(s,x,y,point=None):
    t=dict(id='g'+uuid4().hex,xy_mm=[x,y],yaw_rad=None,mode='auto',stop=True)
    if point: t.update(xy_mm=[point['x'],point['y']],pointId=point['id'])
    s.m['targets'].append(t)
    s.invalidate()
    s.draw()


def nearest(s,x,y,items,xy,radius=10):
    def distance(p):
        a,b=s.project_point(*xy(p))
        return (a-x)**2+(b-y)**2
    p=min(items,key=distance,default=None)
    return p if p and distance(p)<=radius**2 else None


def snap(s,event):
    return nearest(s,event.x,event.y,(p for p in s.m.get('fixedPoints',[]) if not p.get('hidden')),
                   lambda p:(p['x'],p['y']))


def marker(s,x,y):
    name=simpledialog.askstring('固定ドット','名前',initialvalue='点'+str(len(s.m.get('fixedPoints',[]))+1))
    if name:
        apply_points(s,s.m.get('fixedPoints',[])+[dict(id=uuid4().hex,name=name[:100],x=x,y=y,source='manual')])


def manager(s):
    if s.running: return
    window=tk.Toplevel(s.root)
    window.title('固定ドット　経路に追加すると座標が連動します')
    window.transient(s.root)
    window.grab_set()
    field=s.world.field
    key=field['id']+'@'+'x'.join(map(str,field['size_mm']))
    rows=tk.Listbox(window,width=60,height=14,exportselection=False)
    rows.pack(fill='both',expand=True,padx=ui.space(8),pady=ui.space(8))
    def refresh(index=0):
        rows.delete(0,'end')
        for p in s.m.get('fixedPoints',[]):
            label={'manual':'手動','slot':'配置','line':'ライン'}[p['source']]
            rows.insert('end',f"{'○' if p.get('hidden') else '●'} {label}  {p['name']}   {p['x']:.2f}, {p['y']:.2f} mm")
        if rows.size():
            index=min(index,rows.size()-1)
            rows.selection_set(index)
            rows.see(index)
    def act(action):
        points=[dict(p) for p in s.m.get('fixedPoints',[])]
        i=rows.curselection()[0] if rows.curselection() else 0
        p=points[i] if points else None
        if action=='配置・ラインを取得':
            known={q['id'] for q in points}
            for o in field['objects']:
                name='slot-'+o['id']
                x,y=o['pose'][:2]
                if name not in known and all(0<=v<=m for v,m in zip((x,y),field['size_mm'])):
                    points.append(dict(id=name,name=o['id'],source='slot',x=x,y=y))
            for q in topology(field,s.world.reflectance,Event())['points']:
                name='line-'+q['id']
                if name not in known: points.append(dict(q,id=name,name='交点・端点 '+q['id']))
        elif action=='読込':
            path=filedialog.askopenfilename(parent=window,filetypes=[('JSON','*.json')])
            if not path: return
            if Path(path).stat().st_size>2000000: raise ValueError('JSONが大きすぎます')
            raw=json.loads(Path(path).read_text(encoding='utf-8-sig'))
            if raw['version']!=1: raise ValueError('未対応の形式です')
            if raw['mapKey']!=key:
                legacy='x'.join(f'{v:g}' for v in field['size_mm'])+':'
                if not raw['mapKey'].startswith(legacy): raise ValueError('マップが異なります')
                if not messagebox.askokcancel('V7の照合','同じ寸法の旧マップです。現在のマットと一致しますか？',parent=window): return
            points=raw['points']
            validate(points,field,[])
            points=[{k:q[k] for k in ('id','name','x','y','hidden','source') if k in q} for q in points]
        elif action=='保存':
            path=filedialog.asksaveasfilename(parent=window,defaultextension='.json')
            if path:
                with open(path,'x',encoding='utf8') as out:
                    json.dump(dict(version=1,mapKey=key,points=points),out,ensure_ascii=False)
            return
        elif action=='新規':
            p=dict(id=uuid4().hex,source='manual',name='新規',x=0,y=0)
            i=len(points)
            points.append(p)
        elif not p: return
        elif action=='経路へ':
            target_at(s,p['x'],p['y'],p)
            window.destroy()
            return
        elif action=='表示切替': p['hidden']=not p.get('hidden')
        elif action=='削除':
            if p['source']!='manual': raise ValueError('自動点は表示切替で隠せます')
            points.pop(i)
        if action in ('新規','編集'):
            name=simpledialog.askstring('固定ドット','名前',initialvalue=p['name'],parent=window)
            if not name: return
            p['name']=name
            if p['source']!='line':
                xy=simpledialog.askstring('座標','X Y（mm）',initialvalue=f"{p['x']} {p['y']}",parent=window)
                if not xy: return
                p['x'],p['y']=map(float,xy.split())
        apply_points(s,points)
        refresh(i)
    def handle(label):
        try: act(label)
        except Exception as e: messagebox.showerror('固定ドット',str(e)[:180],parent=window)
    for labels in [('経路へ','新規','編集','削除','表示切替'),('配置・ラインを取得','読込','保存')]:
        bar=ttk.Frame(window)
        bar.pack(pady=ui.space(4))
        for text in labels: ttk.Button(bar,text=text,command=lambda t=text:handle(t)).pack(side='left',padx=ui.space(4))
    refresh()
