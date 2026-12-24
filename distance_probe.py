from control_probe import execute
for distance in [15,1000]:
    w=execute('tank(15,5);' if distance==15 else 'tank(500,5); stop(); tank(500,5);')
    assert abs(w.x-250-distance)<2 and abs(w.y-250)<1 and abs(w.travel[0]-w.travel[1])<1
    speeds=[s[4] for s in w.samples]
    print('range',min(speeds),max(speeds),'end',speeds[-1],flush=True)
    assert not any(v<-.5 for v in speeds)
