"""旧版の固定走行例。配布・通常探索から除外。"""
def angled_release(robot,field,targets):
    """Seasonの3番アームで角ごてを水平に押し、後退で工具を離して再進入する試走。"""
    from math import pi,cos,sin,radians,sqrt
    first,last=targets
    tool=next((o for o in field['objects'] if o['id']==first['pushId']),None)
    if (field.get('profile')!='senior-2026' or robot['id']!='blb-season-2026'
        or len(robot['servos'])<3 or robot['servos'][2]['mode']!='continuous'
        or not tool or tool.get('role')!='rectangular' or not tool['dynamic']
        or any(t.get('arm') for t in targets)): return
    x,y,_,_,_,a=field['startPose']
    if (abs(a-pi)>.001 or abs(tool['pose'][5])>.001
        or abs(x-tool['pose'][0]-145.2)>1 or abs(y-tool['pose'][1]-69.2)>1
        or abs(last['xy_mm'][1]-y)>1 or not 400<=x-last['xy_mm'][0]<=415
        or last['yaw_rad'] is None or abs(last['yaw_rad']-a)>.001): return
    # 実際の到達・得点は必ず物理試走で評価。距離は空転を見込んだホスト試験値。
    entry=200
    stroke=round((x-first['xy_mm'][0])/10)*10-entry
    if not 260<=stroke<=280: return
    # 押しと最初の30 mm後退は低速のまま。離脱旋回以降だけ速度を変える。
    reentry=round(x-last['xy_mm'][0]-227)
    for trim,retreat,turn,extension,speed in (
            (4,105,17.77,.5,10),
            (3,105,17.8,.3,10),(3,106,17.6,1.5,10),
            (0,105,18,0,5),(0,106,18,0,5)):
        percent=5
        px,py,yaw=x,y,a
        cmds=[]
        for kind,value,extra in [('arm',3,(1000,.8)),('arm',3,(1500,.06)),
                ('spin',-8.5,None),('tank',entry,None),('spin',8.5,None),
                ('tank',stroke-trim,None),('tank',-30,None),('spin',-19,None),
                ('tank',-retreat,None),('spin',turn,None),('tank',reentry+extension,None)]:
            if kind=='arm':
                pulse,seconds=extra
            else:
                if kind=='spin':
                    yaw-=radians(value)
                    length=abs(radians(value))*robot['track_mm']['value']/2
                else:
                    length=abs(value)
                    px+=value*cos(yaw)
                    py+=value*sin(yaw)
                if kind=='spin' and value==-19: percent=speed
                seconds=max(.2,1.875*length/(12*percent),sqrt(5.774*length/2500),(60*length/30000)**(1/3))+.07
            cmd=dict(kind=kind,value=value,seconds=seconds,x=px,y=py)
            if kind=='arm': cmd['second']=pulse
            if percent!=5: cmd['percent']=percent
            cmds.append(cmd)
        cmds[0].update(compensated=True,approach='短縮・再進入' if trim else '斜め後退・再進入')
        yield cmds



def regression_trials(robot,field,targets):
    if len(targets)==2 and targets[0].get('pushId'):
        yield from angled_release(robot,field,targets)
