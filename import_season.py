"""ユーザーが取得した資料をオフラインで変換。生成物はローカル専用。"""
from pathlib import Path
from hashlib import sha256
from math import radians
from io import BytesIO
import json
import numpy as np
from packages import ROOT,encode_package,read_package,save_new
from cad import load_mesh,visual_glb

REF=ROOT/'references'
OUT=ROOT/'local-data'


def attach(m,assets,path,data):
    assets[path]=data
    m['assets'].append(dict(path=path,sha256=sha256(data).hexdigest()))


def estimate(v,source='参考JSONの物理設定・実測未確認',status='estimated'):
    return dict(value=v,status=status,evidence=source,uncertainty=None)


def xyz(v):
    return [v[0],-v[2],v[1]]


def part(b,color):
    center=xyz(b.get('offsetMm',b.get('posMm')))
    size=b.get('sizeMm') or [2*x for x in b['halfExtentsMm']]
    return dict(offset=center,size=list(map(abs,xyz(size))),angles=list(map(radians,xyz(b.get('rotDeg',[0]*3)))),
                color=b.get('color',color).lower(),sphere=b.get('shape')=='sphere')


def prepare_display(level):
    """公式マットからローカル専用の表示画像を作る。物理の反射率には使わない。"""
    from contextlib import closing
    import pypdfium2 as pdf
    source=next((REF/'wro-official/2026'/level).glob('*Printing-File.pdf'))
    with closing(pdf.PdfDocument(source)) as doc:
        page=doc[0]
        if not np.allclose(np.array(page.get_size())*25.4/72,[2362,1143],atol=.1):
            raise ValueError('マットの寸法不一致')
        raw=page.render(scale=25.4/72).to_pil().convert('RGB').resize((2362,1143))
        key=sha256(raw.tobytes()).hexdigest()
        path=OUT/('display-'+key+'.png')
        if not path.exists():
            high=page.render(scale=2*25.4/72).to_pil().convert('RGB').resize((4724,2286))
            data=BytesIO()
            high.save(data,'PNG')
            save_new(path,data.getvalue())
    return path


def field(level,seed=42):
    import pypdfium2 as pdf
    from competition import randomize
    source=json.loads((REF/'wro-simulator'/f'{level}_2026.json').read_text('utf8'))
    path=next((REF/'wro-official/2026'/level).glob('*Printing-File.pdf'))
    from contextlib import closing
    with closing(pdf.PdfDocument(path)) as doc:
        page=doc[0]
        if not np.allclose(np.array(page.get_size())*25.4/72,[2362,1143],atol=.1):
            raise ValueError('マットの印刷寸法が異なります')
        buf=BytesIO()
        page.render(scale=25.4/72).to_pil().convert('RGB').resize((2362,1143)).save(buf,'PNG')
    start=source['robot']['startPose']
    m=dict(schemaVersion=1,kind='field',profile=level+'-2026',id='rm-'+level+'-2026',revision=1,
           name='WRO 2026 '+level.title(),dataStatus='provisional',assets=[],size_mm=[2362,1143],
           origin='bottom-left',startPose=[start['xMm'],1143-start['zMm'],0,0,0,0],
           objects=[],surfaceId='wro-2026-'+level,reflectance=dict(black=0,white=1),
           shuffle=dict(seed=seed,movableIds=[]),scoreRules=[],mat='mat.png')
    assets={}
    attach(m,assets,'mat.png',buf.getvalue())
    attach(m,assets,'origin.txt',(source['sourceAttribution']+'\n'+path.name+'\nLocal use only').encode())
    for i,o in enumerate(source['missions'],1):
        color=o['blocks'][0]['color'].lower()
        blocks=[part(b,color) for b in o['blocks']]
        colliders=[part(b,color) for b in o['colliders']]
        pose=o['startPose']
        if level=='junior' and pose['yMm']<0 and pose['xMm']<0:
            continue  # 参考データで盤外に退避された予備部品
        role='junior'
        if level=='senior':
            role=('tile' if i<=24 else 'barrier' if i<=28 else 'ball' if i<=32 else
                  ['masonry','rectangular','bowl','frame'][i-33] if i<=36 else 'cell' if i<=48 else 'cement')
        if role=='ball': colliders[0]['sphere']=True
        offsets=np.array([b['offset'] for b in colliders])
        halves=np.array([b['size'] for b in colliders])/2
        lo=(offsets-halves).min(axis=0)
        hi=(offsets+halves).max(axis=0)
        center=(lo+hi)/2
        for b in blocks+colliders: b['offset']=(np.array(b['offset'])-center).tolist()
        pos=(np.array([pose['xMm'],1143-pose['zMm'],pose['yMm']])+center).tolist()
        m['objects'].append(dict(id=o['id'],role=role,pose=[*pos,0,0,radians(pose['yawDeg'])],
            shape=dict(kind='box',size_mm=(hi-lo).tolist()),dynamic=o['type']=='dynamic',
            mass_kg=estimate(o['massGrams']/1000),friction=estimate(o['friction']),
            blocks=blocks,colliders=colliders,color=color))
        if role=='cement': m['shuffle']['movableIds'].append(o['id'])
    if level=='senior':
        from zipfile import ZipFile
        with ZipFile(next(path.parent.glob('*3D-Printing.zip'))) as archive:
            frame=archive.read('Template without logo.stl')
        if not np.allclose(np.ptp(load_mesh(frame,'stl'),axis=(0,1)),[216,166,6],atol=.1):
            raise ValueError('フレーム寸法が異なります')
        attach(m,assets,'frame.stl',frame)
        randomize(m,seed)
    return encode_package(m,assets)


def machine():
    m,assets,_=read_package(ROOT/'examples/demo.wrobot')
    m.update(id='blb-season-2026',name='Blaze Logic Berry 2026（仮設定）',dataStatus='provisional')
    m['mass_kg']=estimate(.778,'specs.txt','specified')
    m['track_mm']=estimate(164,'外幅190mmに幅25mmの仮想車輪を配置')
    for w in m['wheels']:
        w['diameter_mm']=estimate(62,'specs.txt','specified')
        w['pose'][1]=82 if w['side']=='left' else -82
    m['parts']=m['parts'][:4]
    m['servos']=m['servos'][:3]
    for i,(s,a) in enumerate(zip(m['servos'],m['parts'][1:])):
        s['mode']='continuous'
        s['anchor_mm']=[90,(i-1)*55,34]
        a['pose'][:3]=[108,(i-1)*55,34]
        a['shape']['size_mm']=[54,12,10]
    base=m['parts'][0]
    components=[]
    triangles=load_mesh((REF/'test-robot/cad/Season.step').read_bytes(),'step',inventory=components)
    attach(m,assets,'components.json',json.dumps(components).encode())
    triangles=triangles[:,:,[1,0,2]]*[1,-1,1]
    dims=np.array([180,158,95])
    original=np.ptp(triangles,axis=(0,1))
    # CAD表示はmm原寸。衝突用の暫定寸法は別管理。
    base.update(visual='season.glb',pose=[0,0,75,0,0,0])
    base['shape']['size_mm']=dims.tolist()
    attach(m,assets,'season.glb',visual_glb(triangles))
    attach(m,assets,'fit.json',json.dumps(dict(original_mm=original.tolist(),scale=[1,1,1],collision_mm=dims.tolist(),
            specified_mm=[190,225,235],status='provisional',source='Season.step')).encode())
    attach(m,assets,'sources.json',json.dumps({k:sha256((REF/'test-robot'/k).read_bytes()).hexdigest()
            for k in ('cad/Season.step','specs.txt')}).encode())
    m['motorParameters']['nominal_voltage_V']=estimate(7.4,'specs.txt','specified')
    m['motorParameters']['battery_voltage_V']=estimate(7.4,'specs.txt 公称値から仮定')
    return encode_package(m,assets)


def project(level,robot_file=None):
    from packages import replace_asset
    m,a,_=read_package(ROOT/'examples/demo.wproject')
    m['assets']=[]
    a={}
    m.pop('calibration')
    m['id']='season-'+level
    m['name']='WRO 2026 '+level.title() if robot_file else '2026 '+level.title()+' ・ CAD検証'
    m['dataStatus']='provisional'
    m['targets']=[] if robot_file else [dict(id='approach',xy_mm=[480,186.8] if level=='senior' else [650,573],yaw_rad=0,mode='straight',stop=True)]
    for key,f in [('robot',robot_file or OUT/'season.wrobot'),('field',OUT/(level+'.wfield'))]:
        m.pop(key)
        m,a=replace_asset(m,a,key,Path(f).read_bytes())
    m.pop('source')
    m,a=replace_asset(m,a,'source',b'#include "motion.h"\nstruct MyProgram: ml::Program {void runMyProgram(){tank(100,5);}};')
    return encode_package(m,a)


def delivery():
    from packages import replace_asset
    from math import pi
    m,a,_=read_package(OUT/'senior.wproject')
    f,files,_=read_package(BytesIO(a[m['field']['path']]))
    f.update(id='senior-delivery',startPose=[1035,145,0,0,0,pi])
    m,a=replace_asset(m,a,'field',encode_package(f,files))
    m.update(id='senior-tool',name='工具搬送・区間試験',targets=[
        dict(id='push',xy_mm=[568,145],pushId='s26_34',mode='straight',stop=True,yaw_rad=pi),
        dict(id='release',xy_mm=[628,145],mode='reverse',stop=True,yaw_rad=pi,
             delivery=dict(id='s26_34',xy=[600,85],radius=60))])
    return encode_package(m,a)


def prepare_senior():
    # 既存プロジェクトは変更しない。初回だけ必要なSenior資産を生成。
    OUT.mkdir(exist_ok=True)
    if (OUT/'senior.wproject').exists(): return
    prepare_display('senior')
    if not (OUT/'senior.wfield').exists(): save_new(OUT/'senior.wfield',field('senior'))
    save_new(OUT/'senior.wproject',project('senior',ROOT/'examples/wro-sample.wrobot'))


def prepare():
    OUT.mkdir(exist_ok=True)
    for level in ("senior","junior"): prepare_display(level)
    for name,fn in [('senior.wfield',lambda:field('senior')),('junior.wfield',lambda:field('junior')),('season.wrobot',machine),('senior.wproject',lambda:project('senior')),('junior.wproject',lambda:project('junior')),('delivery.wproject',delivery)]:
        p=OUT/name
        if not p.exists(): save_new(p,fn())
        print(name,p.stat().st_size)
    # 既存プロジェクトの倍率・物理設定を保ち、原寸版だけを別登録する。
    _,assets,_=read_package(OUT/'season.wrobot')
    original=OUT/'season-original-mm.wrobot'
    if not original.exists() and 'fit.json' in assets:
        fit=json.loads(assets['fit.json'])
        if fit.get('source')=='Season.step' and fit.get('scale')!=[1,1,1]:
            save_new(original,machine())


if __name__=='__main__': prepare()

