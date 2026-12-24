"""平面上の有向矩形。長さは mm、角度は rad。"""
from math import sin,cos,hypot
from random import Random
from copy import deepcopy


def extent(robot):
    x = y = 0
    for part in robot['parts']+robot['wheels']:
        u,v,_,r,p,t = part['pose']
        if r or p:
            raise ValueError('傾いた部品の接触は未対応です')
        if 'side' in part:
            a,b = part['diameter_mm']['value'],part['width_mm']['value']
        else:
            a,b,_ = part['shape']['size_mm']
        c,s = abs(cos(t)),abs(sin(t))
        x,y = max(x,abs(u)+(a*c+b*s)/2),max(y,abs(v)+(a*s+b*c)/2)
    return x,y


def box(obj):
    x,y,_,r,p,t = obj['pose']
    if r or p: raise ValueError('傾いた競技物は未対応です')
    a,b,_ = obj['shape']['size_mm']
    return x,y,t,a/2,b/2


def radius(body,u,v):
    _,_,t,a,b = body
    c,s = cos(t),sin(t)
    return abs(u*c+v*s)*a+abs(v*c-u*s)*b


def inside(body,size):
    x,y = body[:2]
    return (radius(body,1,0)<=min(x,size[0]-x) and
            radius(body,0,1)<=min(y,size[1]-y))


def contact(a,b):
    dx,dy = b[0]-a[0],b[1]-a[1]
    if hypot(dx,dy)>sum(a[3:])+sum(b[3:]): return None
    best = float('inf')
    for t in (a[2],b[2]):
        c,s = cos(t),sin(t)
        for u,v in ((c,s),(-s,c)):
            d = dx*u+dy*v
            depth = radius(a,u,v)+radius(b,u,v)-abs(d)
            if depth<=1e-9: return None
            if depth<best:
                best = depth
                k = depth if d>=0 else -depth
                delta = u*k,v*k
    return delta


def layout(robot,field,seed=None):
    result = deepcopy(field)
    start = result['startPose']
    bodies = [(*start[:2],start[5],*extent(robot))]
    size = result['size_mm']
    if not inside(bodies[0],size): raise ValueError('開始位置が範囲外です')
    if field.get('profile'):
        if seed is not None and field['profile']=='senior-2026':
            from competition import randomize
            randomize(result,seed)
        elif seed is not None and field['profile']=='junior-2026':
            from competition import randomize_junior
            randomize_junior(result,seed)
        # 立体の積み重ねとフレーム内の色紙を許可する
        for item in result['objects']:
            x,y=item['pose'][:2]
            if not 0<=x<=size[0] or not 0<=y<=size[1]: raise ValueError('物体が範囲外です')
        return result
    movable = set(result['shuffle']['movableIds']) if seed is not None else set()
    rng = Random(seed)
    for obj in sorted(result['objects'],key=lambda o:o['id'] in movable):
        for _ in range(500 if obj['id'] in movable else 1):
            if obj['id'] in movable:
                zone=result['shuffle'].get('zones_mm',{}).get(obj['id'],(0,0,*size))
                b=box(obj)
                rx,ry=radius(b,1,0),radius(b,0,1)
                x,y,u,v=zone
                if u-x<2*rx or v-y<2*ry: raise ValueError('配置領域が狭すぎます')
                obj['pose'][:2]=[rng.uniform(x+rx,u-rx),rng.uniform(y+ry,v-ry)]
            body = box(obj)
            if inside(body,size) and not any(contact(b,body) for b in bodies):
                bodies.append(body)
                break
        else: raise ValueError('重複または範囲外の物体 '+obj['id'])
    if seed is not None: result['shuffle']['seed'] = seed
    return result


