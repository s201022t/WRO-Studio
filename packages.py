from pathlib import Path
from io import BytesIO
from hashlib import sha256
from zipfile import ZipFile, ZIP_DEFLATED
from jsonschema import Draft202012Validator
import json
import math

ROOT = Path(__file__).parent
KINDS = dict(wrobot="robot", wfield="field", wcal="calibration", wrun="run", wproject="project")
LIMIT = 500 * 1024**2


def unique(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("キーが重複しています")
    return obj


def finite(value):
    n = float(value)
    if not math.isfinite(n):
        raise ValueError("有限の数値が必要です")
    return n


def read_package(source, expected=None, depth=0, budget=None):
    if budget is None:
        budget = [LIMIT]
    if depth > 2:
        raise ValueError("入れ子が深すぎます")
    with ZipFile(source) as z:
        names = set()
        if len(z.filelist) >= 2000:
            raise ValueError("ファイル数が上限を超えました")
        for entry in z.filelist:
            path = entry.orig_filename
            budget[0] -= entry.file_size
            if budget[0] < 0 or entry.file_size > 200*1024**2 or (entry.external_attr >> 16) & 0o170000 == 0o120000 or (entry.compress_size and
                    entry.file_size > 200 * entry.compress_size):
                raise ValueError("展開サイズまたは圧縮率が過大です")
            if (path.casefold() in names or any(c in path for c in ':\\\x00')
                    or any(p in ('', '.', '..') for p in path.split('/'))):
                raise ValueError("不正または重複したパスです")
            names.add(path.casefold())
        m = json.loads(z.read('manifest.json').decode(), object_pairs_hook=unique,
                       parse_constant=finite, parse_float=finite)
        kind = m['kind']
        if kind not in KINDS.values() or expected and kind != expected:
            raise ValueError("定義の種類が一致しません")
        schema = ROOT / 'schemas' / (kind + '.schema.json')
        Draft202012Validator(json.loads(schema.read_text('utf8'))).validate(m)
        assets, children = {}, {}
        for a in m['assets']:
            path = a['path']
            data = z.read(path)
            if path in assets or path == 'manifest.json' or sha256(data).hexdigest() != a['sha256']:
                raise ValueError("資産の重複または破損")
            assets[path] = data
            ext = path.split('.')[-1].lower()
            if ext in KINDS:
                children[path] = read_package(BytesIO(data), KINDS[ext], depth+1, budget)[0]
        if set(z.namelist()) != set(assets) | {'manifest.json'}:
            raise ValueError("未登録のファイルがあります")
    if kind in ('run','calibration'):
        from metrics import trace
        path=m.get('trajectory') or m.get('trace')
        if path:
            if path not in assets: raise ValueError('軌跡ファイルが見つかりません')
            trace(assets[path])
    if kind == 'field':
        ids = {o['id'] for o in m['objects']}
        if len(ids)!=len(m['objects']) or not set(m['shuffle']['movableIds']) <= ids:
            raise ValueError('物体IDまたは配置参照が不正です')
        for item in m['objects']:
            joint=item.get('joint')
            if joint:
                lo,hi=joint['limits']
                if not item['dynamic'] or not lo<=0<=hi or lo==hi or not math.hypot(*joint['axis'])>1e-9:
                    raise ValueError('関節の可動範囲または軸が不正です')
            for path in (item.get('visual'),item['shape'].get('mesh')):
                if path and (path not in assets or path.rsplit('.',1)[-1].lower() not in ('glb','stl','obj','io','step','stp')):
                    raise ValueError('物体のモデルが見つかりません')
            if item['shape']['kind']=='hull' and not item['shape'].get('mesh'):
                raise ValueError('凸包用のメッシュが必要です')
        if m.get('profile')=='senior-2026':
            from collections import Counter
            from competition import COLORS
            counts=Counter(o.get('role') for o in m['objects'])
            if (counts!=dict(tile=24,ball=4,barrier=4,rectangular=1,masonry=1,bowl=1,
                             frame=1,cell=12,cement=40) or m['size_mm']!=[2362,1143]):
                raise ValueError('Seniorの物体または寸法が不足しています')
            for o in m['objects']:
                if o['role'] in ('tile','cement','cell') and o.get('color') not in COLORS:
                    raise ValueError('競技色が不正です')
                if o['role']=='cell' and not o.get('blocks'):
                    raise ValueError('色紙の表示データがありません')
            if Counter(o['color'] for o in m['objects'] if o['role']=='cement')!=dict.fromkeys(COLORS,10):
                raise ValueError('セメントの色別個数が不正です')
        for k,(x,y,u,v) in m['shuffle'].get('zones_mm',{}).items():
            if k not in m['shuffle']['movableIds'] or not (x<u<=m['size_mm'][0] and y<v<=m['size_mm'][1]):
                raise ValueError('ランダム配置の範囲が不正です')
        for rule in m['scoreRules']:
            x1,y1,x2,y2=rule['zone_mm']
            if rule['objectId'] not in ids or x2<=x1 or y2<=y1:
                raise ValueError('採点対象か区域の指定が不正です')
        if 'mat' in m and m['mat'] not in assets:
            raise ValueError('マット画像がありません')
    if kind == 'project':
        for key in ('robot','field','calibration'):
            ref = m.get(key)
            if ref:
                child = children[ref['path']]
                if child['kind'] != key or any(child[k] != ref[k] for k in ('id','revision')):
                    raise ValueError("参照先が一致しません")
        if m.get('fixedPoints') or any('pointId' in t for t in m['targets']):
            from dots import validate
            validate(m.get('fixedPoints',[]),children[m['field']['path']],m['targets'])
        movable={o['id'] for o in children[m['field']['path']]['objects'] if o['dynamic']}
        if any(t.get('pushId') and (t['pushId'] not in movable or t['mode']!='straight') for t in m['targets']):
            raise ValueError('押し搬送には可動物体と前進指定が必要です')
        for i,t in enumerate(m['targets']):
            if 'arm' in t and t['arm'][0]>len(children[m['robot']['path']]['servos']):
                raise ValueError('未搭載のサーボを指定しています')
            if 'delivery' in t and (i!=len(m['targets'])-1 or t['delivery']['id'] not in {g.get('pushId') for g in m['targets']}):
                raise ValueError('搬送先は押す物体を指定した経路の最終点に設定してください')
        src = m['source']
        if sha256(assets[src['path']]).hexdigest() != src['sha256']:
            raise ValueError("ソースが一致しません")
    if kind == 'robot':
        for part in m['parts']:
            for path in (part.get('visual'),part['shape'].get('mesh')):
                if path and path not in assets: raise ValueError('機体資産がありません')
        parts = {p['id'] for p in m['parts']}
        if (len(parts) != len(m['parts']) or {w['side'] for w in m['wheels']} != {'left','right'}
                or sorted(s['channel'] for s in m['lineSensors']) not in ([0,1],[0,1,2,3])
                or any(s['partId'] not in parts for s in m['servos'])):
            raise ValueError("機体の構成が不正です")
    if kind == 'calibration' and set(m['fitRunIds']).intersection(m['holdoutRunIds']):
        raise ValueError("検証走行と学習走行が重複しています")
    return m, assets, children


def save_new(path,data):
    import tempfile,os
    path=Path(path)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        tmp=Path(f.name)
    try:
        with tmp.open('wb') as out:
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
        if os.name=='nt':
            tmp.rename(path)
        else:
            os.link(tmp,path)
    finally:
        tmp.unlink(missing_ok=True)


def save_project(path,manifest,assets):
    if manifest['kind']!='project':
        raise ValueError('プロジェクトが必要です')
    save_new(path,encode_package(manifest,assets))


def replace_asset(m, assets, key, data):
    from copy import deepcopy
    m,assets = deepcopy(m),assets.copy()
    if key == 'source':
        ref = dict(apiProfile='WRO2027-MyProgram',sha256=sha256(data).hexdigest())
        path = 'source/program.h'
    else:
        item = read_package(BytesIO(data),key)[0]
        ref = dict(id=item['id'],revision=item['revision'])
        path = key+'.'+next(ext for ext,kind in KINDS.items() if kind==key)
    old = m.get(key,{}).get('path')
    if old:
        assets.pop(old)
        m['assets'] = [a for a in m['assets'] if a['path']!=old]
    if path in assets:
        raise ValueError('既存の資産とファイル名が重複します')
    assets[path] = data
    m[key] = dict(ref,path=path)
    m['assets'].append(dict(path=path,sha256=sha256(data).hexdigest()))
    return m,assets



def encode_package(m,assets):
    buf = BytesIO()
    with ZipFile(buf,'w',ZIP_DEFLATED) as z:
        z.writestr('manifest.json',json.dumps(m,ensure_ascii=False,allow_nan=False))
        for name,data in assets.items():
            z.writestr(name,data)
    read_package(buf,m['kind'])
    return buf.getvalue()
