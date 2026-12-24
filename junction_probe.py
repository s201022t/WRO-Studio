from control_probe import execute
from math import degrees
for name,side in [('tline',0),('tlineL',1),('tlineR',-1)]:
    def mat(x,y):
        if 390<=x<=410 and (y-250)*side>=0: return 0.
        return 1. if abs(y-250)>20 else .5
    w=execute(name+'(1,5,250);',mat)
    assert 320<w.x<395
for angle in [90,-180,37]:
    w=execute(f'spin({angle},5);')
    print('deg',degrees(w.yaw))
    assert abs(degrees(w.yaw)+angle)<2
