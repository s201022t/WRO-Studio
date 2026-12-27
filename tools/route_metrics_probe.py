"""Actual candidate search, synthetic fixtures. Prediction is not a simulated run."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from threading import Event
from time import perf_counter
from math import pi
import json
from test_world import demo
from route import candidates, cpp


def main():
    for label, goal, yaw, reflectance, required in [
        ('line',[450,250],0,lambda x,y:.5 if abs(y-250)<=20 else 1,'line'),
        ('curve',[450,450],pi/2,None,'curve'),
        ('shift',[650,350],0,None,'shift'),
    ]:
        world=demo()
        target=dict(xy_mm=goal,yaw_rad=yaw,mode='auto',stop=True)
        start=perf_counter()
        plans=candidates(world.robot,world.field,[target],Event(),reflectance)
        elapsed=perf_counter()-start
        rows=[dict(kinds=[c['kind'] for c in p],predicted_seconds=sum(c['seconds'] for c in p),
                   stops=cpp(p).count('stop();'),passes=cpp(p).count('pass();')) for p in plans]
        print(json.dumps(dict(case=label,search_seconds=elapsed,candidates=rows,
                              fastest=min(r['predicted_seconds'] for r in rows)),ensure_ascii=False),flush=True)
        assert any(required in r['kinds'] for r in rows),f'{label} candidate missing'

if __name__=='__main__': main()
