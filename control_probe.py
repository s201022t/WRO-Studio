import environment
from threading import Event
from host import ROOT,snapshot,launch
from test_world import demo
from time import monotonic

folder=environment.motion()
trusted,original=snapshot(folder)
EXPECTED='42cce79e807c8b3f521d9f047c6b5be9c0af5eec2eb9bc87d8a23ae676048ea4'
if trusted!=EXPECTED:
    raise PermissionError(f'MOTIONとrunner.cppの組み合わせが承認済み版と異なります。実行を中止しました。照合値 {trusted} / 承認値 {EXPECTED}')


def execute(body,reflectance=lambda x,y:1):
    code=('#include "motion.h"\nstruct MyProgram: ml::Program {void runMyProgram(){'+body+'}};').encode()
    digest,files=snapshot(folder,code)
    if any(files[k]!=v for k,v in original.items() if k!='program.h'):
        raise PermissionError
    w=demo(reflectance)
    with launch(folder,digest,Event(),True,code) as p:
        while not w.tick(p):
            pass
        assert p.wait(1)==0
    print(digest[:10],body,w.seq,w.x,w.y,flush=True)
    return w


if __name__=='__main__':
    a=execute('tank(100,5);')
    try: execute('tank(100);')
    except RuntimeError as e:
        assert 'program.h' in str(e)
        print('compile error detected')
    else: raise AssertionError
    b=execute('tank(200,5);')
    assert abs(b.x-a.x-100)<2
    c=execute('tank(-100,5);')
    assert abs(c.x-150)<2
    body='for(int i=0;i<1;++i) if(i==0) line(100,5);'
    try: execute(body)
    except RuntimeError as e:
        print(str(e))
        assert '異常 9' in str(e)
    else: raise AssertionError
    try: execute(body,lambda x,y:float(abs(y-250)>20))
    except RuntimeError as e: assert '異常 10' in str(e)
    else: raise AssertionError
    d=execute(body,lambda x,y:1. if abs(y-250)>20 else .5)
    assert abs(d.x-350)<2
    assert snapshot(folder)[0]==trusted

