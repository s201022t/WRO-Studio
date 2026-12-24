"""Senior 2026の配置と終端評価。判定の許容差は仮想試験専用。"""
from random import Random
from math import radians,hypot
from collections import defaultdict
import numpy as np

COLORS=['#ffd630','#1a7935','#0150c6','#ffffff']
STORAGE=[(2162,838,2312,1057),(2162,588,2312,807),(2162,337,2312,556),(2162,87,2312,307)]
DEST=[(1024,464,1339,563),(1339,464,1439,930),(923,464,1023,930),(1024,830,1338,930)]
TOOLS={'rectangular':(490,0,710,172),'bowl':(1598,325,1776,626),'masonry':(60,47,313,313)}


def randomize(m,seed):
    rng=Random(seed)
    m['shuffle']['seed']=seed
    for color,(x,y,u,v) in zip(COLORS,STORAGE):
        positions=[(x+15+30*i,y+29+54*j) for i in range(5) for j in range(4)]
        rng.shuffle(positions)
        for obj in m['objects']:
            if obj.get('role')=='cement' and obj['color']==color:
                a,b=positions.pop()
                obj['pose'][:2]=[a+rng.uniform(-6,6),b+rng.uniform(-1,1)]
                obj['pose'][5]=radians(rng.uniform(-7,7))
    pattern=COLORS*3
    rng.shuffle(pattern)
    for obj in m['objects']:
        if obj.get('role')=='cell':
            obj['color']=obj['blocks'][0]['color']=pattern.pop()


def score_sheet(field,scene):
    # 床接触または色紙との接触を物体ごとに集約
    d=scene.scoring_state()
    objects=field['objects']
    by_body={scene.model.body(name).id:i for i,name in enumerate(scene.objects)}
    groups=defaultdict(list)
    for i,o in enumerate(objects): groups[o['role']].append(i)
    floor=defaultdict(list)
    links=defaultdict(set)
    for c in d.contact:
        a,b=[by_body.get(scene.model.geom_bodyid[g]) for g in c.geom]
        if a is not None and b is not None:
            links[a].add(b);links[b].add(a)
        elif 0 in c.geom and (a is not None or b is not None):
            floor[a if a is not None else b].append(c.pos[:2]*1000)
    def count(i,zone):
        x,y,u,v=zone
        return sum(x<=a<=u and y<=b<=v for a,b in floor[i])
    def pos(i): return d.body(scene.objects[i]).xpos*1000
    def upright(i): return d.body(scene.objects[i]).xmat[8]>.995
    if field.get('profile')=='junior-2026':
        return junior_scores(objects,floor,links,pos,upright)
    scores={}
    for role,zone in TOOLS.items():
        for i in groups[role]:
            n=count(i,zone)
            scores[role]=(15 if n==len(floor[i]) else 5) if n else 0
    used=set()
    scores["mosaic"]=0
    for cell in groups['cell']:
        best=(0,None)
        for t in links[cell].intersection(groups['tile'])-used:
            if pos(t)[2]<pos(cell)[2]: continue
            correct=(objects[t]['color']==objects[cell]['color'] and upright(t) and not floor[t]
                     and links[t].intersection(groups['cell'])=={cell})
            score=10 if correct else 5
            if score>best[0]: best=score,t
        scores['mosaic']+=best[0]
        used.add(best[1])
    qualified=set()
    for _ in groups['cement']:
        old=len(qualified)
        for i in groups['cement']:
            zone=DEST[COLORS.index(objects[i]['color'])]
            n=count(i,zone)
            supports=[j for j in links[i] if pos(j)[2]<pos(i)[2]]
            if (n and n==len(floor[i])) or (not floor[i] and supports and all(
                j in qualified and objects[j]['color']==objects[i]['color'] for j in supports)):
                qualified.add(i)
        if len(qualified)==old: break
    scores['cement']=len(qualified)
    scores['barriers']=0
    for i in groups['barrier']:
        x,y,z=objects[i]['pose'][:3]
        a,b,_=objects[i]['shape']['size_mm']
        zone=(x-a/2-4,y-b/2-4,x+a/2+4,y+b/2+4)
        if floor[i] and count(i,zone)==len(floor[i]) and upright(i) and any(
            pos(k)[2]>80 for k in links[i].intersection(groups['ball'])):
            scores['barriers']+=7
    scores['total']=min(233,sum(scores.values()))
    return scores


def evaluate_field(field,scene):
    return score_sheet(field,scene)['total']


def randomize_junior(field,seed):
    """2026 Juniorの4枠と石畳。位置範囲はマット内側に限定。"""
    from contacts import box,contact
    rng=Random(seed)
    markers=[o for o in field['objects'] if o['id'].startswith('j26_shuffle_')]
    dirt=[o for o in field['objects'] if o['id'].startswith('j26_peg_')]
    if len(markers)!=4 or len(dirt)!=10 or field['size_mm']!=[2362,1143]:
        raise ValueError('Junior 2026の4枠と粒10個を確認できません')
    for obj,color in zip(markers,rng.sample(['#ffd630','#d20e00','#1a7935','#0150c6','#1e2228'],4)):
        obj['color']=color
        for block in obj['blocks']+obj['colliders']: block['color']=color
    occupied=[box(o) for o in field['objects'] if o not in dirt]
    for obj in dirt:
        for attempt in range(500):
            obj['pose'][:2]=[rng.uniform(1980,2180),rng.uniform(420,740)]
            obj['pose'][5]=rng.uniform(0,radians(180))
            body=box(obj)
            if all(contact(body,b) is None for b in occupied):
                occupied.append(body)
                break
        else: raise ValueError('粒が重ならない配置を作れませんでした')
    field['shuffle']['seed']=seed


def cobblestone(x,y):
    """印刷図の茶色領域を折れ線で近似。バリア下を含め、青線と来場者枠を除く。"""
    if 2077<=x<=2268 and (238<=y<=339 or 782<=y<=883): return False
    if 1904<=x<=1924 and 422<=y<=723: return False
    if 2278<=x<=2342 and 438<=y<=709: return True
    # 左右の輪郭は印刷図上端からの距離で補間する。
    row=1143-y
    if row<308 or row>908: return False
    left=np.interp(row,[308,336,364,399,407,418,723,770,797,850,908],
                       [2020,1970,1918,1893,1892,1911,1913,1877,1874,2077,2356])
    right=np.interp(row,[308,340,365,420,908],[2020,2300,2354,2356,2356])
    return left<=x<=right


def junior_scores(objects,floor,links,pos,upright):
    """2026国際ルール。座標は印刷マットからmmで読み取った近似値。"""
    from collections import Counter
    visitors={'#d20e00':(878,963,1669,1143),'#1a7935':(923,0,1624,180),
              '#000612':(2077,782,2268,883),'#0150c6':(2077,238,2268,339)}
    exhibits=dict(zip(('#d20e00','#1a7935','#1e2228','#0150c6','#ffd630'),
                      (1010,1142,1274,1406,1538)))
    barriers={11:(1969,1054,2240,1118),12:(2278,438,2342,709),13:(1917,200,1981,280)}
    scores=dict(visitors=0,red=0,yellow=0,artefacts=0,dirt=0,barriers=0,parrot=0)
    def inside(p,z):
        return z[0]<=p[0]<=z[2] and z[1]<=p[1]<=z[3]
    def points(i,z,full,partial):
        hits=sum(inside(p,z) for p in floor[i])
        if not hits: return 0
        return full if hits==len(floor[i]) and upright(i) else partial
    ids={}
    for i,o in enumerate(objects):
        key=o['id']
        if key.startswith('j26_peg_'):
            if floor[i] and not any(cobblestone(x,y) for x,y in floor[i]):
                scores['dirt']+=2
        elif key.startswith('j26_shuffle_'):
            x=exhibits.get(o.get('color'))
            if x: scores['artefacts']+=points(i,(x-24,1048,x+24,1096),15,5)
        elif key.startswith('j26_') and key[4:6].isdigit():
            ids[int(key[4:6])]=i
    used=set()
    for n,i in ids.items():
        if n<=4:
            colors=Counter(b.get('color') for b in objects[i].get('blocks',[]) if b.get('color') in visitors)
            if colors: scores['visitors']+=points(i,visitors[colors.most_common(1)[0][0]],10,5)
        elif n in (5,9) and upright(i):
            scores['red']+=max(points(i,(1592,y-40,1672,y+40),15,10) for y in (404,739))
        elif n in (7,8) and upright(i):
            for top in (6,10):
                k=ids.get(top)
                if k in links[i] and k not in used and upright(k) and not floor[k] and pos(k)[2]>pos(i)[2]+40:
                    score=max(points(i,(1772,y-32,1836,y+32),25,15) for y in (232,911))
                    if score:
                        scores['yellow']+=score
                        used.add(k)
                        break
        elif n in barriers:
            scores['parrot' if n==13 else 'barriers']+=points(i,barriers[n],10,0)
    scores['total']=sum(scores.values())
    return scores
