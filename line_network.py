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
