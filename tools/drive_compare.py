"""通常機体と合成試験路。V7とMOTIONの時間モデルは別。外部制御は実行しない。"""
import json
import sys
from math import pi
from pathlib import Path
from threading import Event
from time import perf_counter
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from packages import ROOT,read_package
from line_network import topology
from test_world import demo
from route import candidates,cpp,child,environment


def compare(robot):
    field=demo().field
    for name,points in [
        ('line',[(450,250,0)]),('curve',[(450,450,pi/2)]),('shift',[(650,350,0)]),
        ('curve-pass',[(450,450,pi/2),(450,650,pi/2)]),
        ('shift-pass',[(650,350,0),(850,350,0)]),
        ('straight',[(850,250,0)])]:
        sample=(lambda x,y:.5 if abs(y-250)<=20 else 1) if name=='line' else None
        targets=[dict(mode='auto',xy_mm=[x,y],yaw_rad=yaw,stop=i==len(points)-1)
                 for i,(x,y,yaw) in enumerate(points)]
        stop=Event()
        start=perf_counter()
        plans=candidates(robot,field,targets,stop,sample)
        elapsed=perf_counter()-start
        required=name.split('-')[0] if name!='straight' else 'tank'
        assert any(p[0]['kind']==required for p in plans),name
        for plan in plans:
            source=cpp(plan)
            assert source.count('pass();')==len(points)-1
            assert source.count('stop();')==len(plan)-len(points)+1
            assert abs(plan[-1]['x']-points[-1][0])<.01 and abs(plan[-1]['y']-points[-1][1])<.01
        graph=topology(field,sample,stop) if sample else None
        for speed in (5,10):
            request=dict(robot=robot,field=field,targets=targets,network=graph,percent=speed)
            start=perf_counter()
            with child([str(environment.node()),'tools/v7_compare.mjs'],ROOT,stop,10) as proc:
                out=proc.communicate(json.dumps(request).encode())[0].decode()
                if proc.returncode: raise ValueError(out)
            v7_time=perf_counter()-start
            report=json.loads(out)
            v7=report['steps']
            allowed=[p for p in plans if max(c.get('percent',5) for c in p)<=speed]
            best=allowed[0]
            print(json.dumps(dict(case=name,limit=speed,search_s=round(elapsed,4),
                kinds=[c['kind'] for c in best],prediction_s=round(sum(c['seconds'] for c in best),4),
                requested_s=round(min(sum(c['seconds'] for c in p) for p in allowed if p[0]['kind']==required),4),
                v7_search_s=round(v7_time,4),v7_forward_boundary=report['joins'],v7_kinds=[c['kind'] for c in v7],
                v7_prediction_s=round(sum(c['seconds'] for c in v7),4),
                simulation_s=None,contacts=None,endpoint_error_mm=None)),flush=True)


if __name__=='__main__':
    compare(read_package(ROOT/'local-data/season.wrobot')[0])
