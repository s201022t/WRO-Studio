"""共有パッケージの作成、検証と独立走行の比較。"""
import argparse,json
from pathlib import Path
from packages import KINDS, LIMIT, unique, finite, read_package, save_new, encode_package, sha256
from metrics import compare


def pack(manifest,out):
    root=manifest.resolve().parent
    m=json.loads(manifest.read_text('utf-8-sig'),object_pairs_hook=unique,parse_constant=finite,parse_float=finite)
    if KINDS.get(out.suffix[1:])!=m['kind']: raise ValueError('拡張子が一致しません')
    assets={}
    remaining=LIMIT
    for a in m['assets']:
        name=a['path']
        if (any(c in name for c in ':\\\0') or any(x in ('','.','..') or x.endswith((' ','.')) for x in name.split('/'))
                or name in assets or Path(name).is_reserved()):
            raise ValueError('不正な資産名')
        path=(root/name).resolve(strict=True)
        if not path.is_relative_to(root) or not path.is_file(): raise ValueError('資産がフォルダー外です')
        size=path.stat().st_size
        remaining-=size
        if size>200*1024**2 or remaining<0: raise ValueError('資産が大きすぎます')
        assets[name]=path.read_bytes()
        digest=sha256(assets[name]).hexdigest()
        if a.get('sha256') not in (None,digest): raise ValueError('資産ハッシュが異なります '+name)
        a['sha256']=digest
    save_new(out,encode_package(m,assets))


def holdout(cal,reference,before,after):
    a,b,c=(p[0] for p in (reference,before,after))
    if (a['id'] not in cal['holdoutRunIds'] or a['id'] in cal['fitRunIds']
            or len({a['id'],b['id'],c['id']})!=3 or b.get('calibrationId')
            or c.get('calibrationId')!=cal['id'] or any(a[k]!=cal[k] for k in ('robotId','robotRevision','sourceSha256'))
            or b['origin']!='simulated' or c['origin']!='simulated'):
        raise ValueError('独立走行・補正の対応が不正です')
    details=[json.loads(p[1]['conditions.json']) for p in (before,after)]
    if details[1]['calibrationRevision']!=cal['revision'] or details[0]['surfaceId']!=cal['surfaceId']:
        raise ValueError('補正版または路面の不一致')
    for key in ('physicsVersion','sleepEnabled'):
        if details[0].get(key)!=details[1].get(key): raise ValueError('物理環境が一致しません '+key)
    for key in ('robotSha256','fieldSha256','step_s'):
        if details[0][key]!=details[1][key]: raise ValueError('構成不一致 '+key)
    base=compare(reference,before)
    improved=compare(reference,after)
    return dict(referenceId=a['id'],origin=a['origin'],baseline=base,corrected=improved,
                rmseReduced=improved['rmse_mm']<base['rmse_mm'])


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    sub=parser.add_subparsers(dest='cmd',required=True)
    for name,args in [('pack','manifest out'),('inspect','package'),('holdout','cal reference before after out')]:
        p=sub.add_parser(name)
        for key in args.split(): p.add_argument(key,type=Path)
    a=parser.parse_args()
    try:
        if a.cmd=='pack': pack(a.manifest,a.out)
        if a.cmd=='inspect':
            m,assets,_=read_package(a.package,KINDS[a.package.suffix[1:]])
            print(json.dumps(m,ensure_ascii=False,indent=2))
            if 'conditions.json' in assets: print(assets['conditions.json'].decode())
        if a.cmd=='holdout':
            result=holdout(read_package(a.cal,'calibration')[0],*(read_package(p,'run') for p in [a.reference,a.before,a.after]))
            save_new(a.out,json.dumps(result,ensure_ascii=False,indent=2).encode())
    except Exception as exc: parser.error(str(exc)[:450])
