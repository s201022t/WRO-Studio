"""直交ライン網を反射率から抽出し交点で分割する。"""
def topology(field,sample,stop):
    w,h=field['size_mm']
    step=max(5,w/600,h/400)
    nx,ny=int(w/step),int(h/step)
    mask=[]
    for j in range(ny):
        if stop.is_set(): raise InterruptedError('停止しました')
        mask.append([sample((i+.5)*step,(j+.5)*step)<.7 for i in range(nx)])
    def spans(rows):
        active={}
        for i,row in enumerate(rows):
            a=None
            for j,dark in enumerate((*row,False)):
                if dark and a is None: a=j
                if not dark and a is not None:
                    if 5<=(j-a)*step<=50:
                        center=(a+j)*step/2
                        active.setdefault(center,[]).append(i)
                    a=None
        for center,indices in active.items():
            first=prev=indices[0]
            for i in indices[1:]+[indices[-1]+100]:
                if (i-prev-1)*step>50:
                    if (prev-first+1)*step>=65:
                        yield (center,first*step,(prev+1)*step)
                    first=i
                prev=i
    vertical=list(spans(mask))
    horizontal=list(spans(zip(*mask)))
    if len(vertical)+len(horizontal)>250: raise ValueError('ラインの候補が多すぎます')
    points={}
    edges=[]
    def node(x,y):
        return points.setdefault((x,y),dict(x=x,y=y,id=str(len(points)),source='line'))
    for transposed,lines,other in [(False,horizontal,vertical),(True,vertical,horizontal)]:
        for c,start,end in lines:
            intersections={d for d,lo,hi in other if lo-25<=c<=hi+25 and start-25<=d<=end+25}
            positions=sorted(intersections|{start,end})
            for u,v in zip(positions,positions[1:]):
                a,b=[node(c,z) if transposed else node(z,c) for z in (u,v)]
                edges.append(dict(a=a,b=b,nodeA=a['id'],nodeB=b['id'],enabled=True))
    return dict(points=list(points.values()),lines=edges)


def known_network(field):
    """V7の既存グラフと同じ原点・寸法を使う。ライン外の印刷模様は再抽出しない。"""
    from pathlib import Path
    import json
    names={'senior-2026':'WRO2026Senior_ed8a2918.png.graph.json',
           'junior-2026':'WRO2026Junior_19082739.png.graph.json'}
    name=names.get(field.get('profile'))
    if not name or field['size_mm']!=[2362,1143]: return None
    path=Path(__file__).parent/'legacy/diffdrive-cad/competition'/name
    if not path.is_file(): return None
    raw=json.loads(path.read_text(encoding='utf8'))
    if [raw['widthMm'],raw['heightMm']]!=field['size_mm']: return None
    nodes={n['id']:dict(id='graph-'+n['id'],x=n['xMm'],y=n['yMm'],source='line',
                       name={'junction':'交差点','corner':'曲がり角','endpoint':'ライン終端'}[n['kind']]+' '+n['id'])
           for n in raw['nodes']}
    edges=[e for e in raw['edges'] if e['isStraight'] and len(e['points'])==2 and e['lengthMm']>=35]
    # V7 map-graph.mjs と同じ軸合わせ（座標の誤差を4.5mm以内でまとめる）。
    for axis,other in [('x','y'),('y','x')]:
        groups={key:key for key in nodes}
        def root(key):
            while groups[key]!=key: key=groups[key]
            return key
        for e in edges:
            a,b=nodes[e['a']],nodes[e['b']]
            if abs(a[axis]-b[axis])<=4.5 and abs(a[other]-b[other])>=35:
                groups[root(e['a'])]=root(e['b'])
        components={}
        for key,node in nodes.items(): components.setdefault(root(key),[]).append(node)
        for ns in components.values():
            values=sorted(n[axis] for n in ns)
            if values[-1]-values[0]<=8:
                for n in ns: n[axis]=values[len(values)//2]
    lines=[dict(a=dict(x=nodes[e['a']]['x'],y=nodes[e['a']]['y']),
                b=dict(x=nodes[e['b']]['x'],y=nodes[e['b']]['y']),
                nodeA=nodes[e['a']]['id'],nodeB=nodes[e['b']]['id'],enabled=True) for e in edges]
    connected={l[k] for l in lines for k in ('nodeA','nodeB')}
    return dict(points=[n for n in nodes.values() if n['id'] in connected],lines=lines)
