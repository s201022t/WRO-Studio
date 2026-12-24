import csv
from io import StringIO
from math import ceil,isfinite,hypot,atan2,cos,sin,sqrt
from bisect import bisect_left


def trace(data):
    rows=csv.reader(StringIO(data.decode('utf-8-sig')))
    if next(rows,None)!=['t_s','x_mm','y_mm','yaw_rad','left_mm_s','right_mm_s','quality']:
        raise ValueError('軌跡CSVの列が一致しません')
    previous=-1
    output=[]
    for row in rows:
        if len(row)!=7 or row[6] not in ('estimated','observed','missing','synthetic'):
            raise ValueError('軌跡の品質または列数を確認してください')
        vals=[float(v) if v else None for v in row[:6]]
        t=vals[0]
        if (t is None or t<0 or t<=previous or
                any(v is not None and not isfinite(v) for v in vals)):
            raise ValueError('軌跡の時刻または数値が不正です')
        previous=t
        if row[6] in ('observed','synthetic') and None not in vals[:4]:
            output.append(tuple(vals[:4]))
    return output


def dynamics(rows):
    t,x,y,theta=rows[-1]
    overshoot=max((a-x)*cos(theta)+(b-y)*sin(theta) for _,a,b,_ in rows)
    speeds=[((u+t)/2,hypot(a-x,b-y)/(u-t)) for (t,x,y,_),(u,a,b,_) in zip(rows,rows[1:])]
    accelerations=[(b-a)/(u-t) for (t,a),(u,b) in zip(speeds,speeds[1:])]
    return max([0]+accelerations),min([0]+accelerations),overshoot


def compare(physical,simulation):
    a,assets,_=physical
    b,files,_=simulation
    for key in ('robotId','robotRevision','fieldId','fieldRevision','sourceSha256','seed'):
        if a[key]!=b[key]: raise ValueError('走行条件が一致しません '+key)
    if a['status']!='finished' or b['status']!='finished':
        raise ValueError('完了した走行を選択してください')
    ref=trace(assets[a['trajectory']])
    sim=trace(files[b['trajectory']])
    if len(ref)<2 or len(sim)<2: raise ValueError('観測点が不足しています')
    times=[r[0] for r in sim]
    errors=[]
    lateral=[]
    for t,x,y,theta in ref:
        if not times[0]<=t<=times[-1]: continue
        i=max(1,bisect_left(times,t))
        start,end=sim[i-1:i+1]
        u=(t-start[0])/(end[0]-start[0])
        dx,dy=[v-(p+(q-p)*u) for v,p,q in zip((x,y),start[1:3],end[1:3])]
        errors.append(dx*dx+dy*dy)
        lateral.append(abs(-sin(theta)*dx+cos(theta)*dy))
    if len(errors)<2: raise ValueError('共通時刻の観測が不足しています')
    angle=sim[-1][3]-ref[-1][3]
    differences=sorted(sqrt(e) for e in errors)
    accel,brake,overshoot=[abs(x-y) for x,y in zip(dynamics(ref),dynamics(sim))]
    return dict(accel_delta=accel,brake_delta=brake,overshoot_delta=overshoot,p95_mm=differences[ceil(.95*len(errors))-1],max_mm=differences[-1],
                lateral_mm=max(lateral),n=len(errors),rmse_mm=sqrt(sum(errors)/len(errors)),
                endpoint_mm=hypot(sim[-1][1]-ref[-1][1],sim[-1][2]-ref[-1][2]),
                endpoint_rad=abs(atan2(sin(angle),cos(angle))),
                time_error_s=abs(a['duration_s']-b['duration_s']))
