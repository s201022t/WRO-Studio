import environment
from test_world import demo
from host import launch,ROOT
from threading import Event

if __name__=='__main__':
    w = demo()
    try:
        with launch(environment.motion(),
                    '42cce79e807c8b3f521d9f047c6b5be9c0af5eec2eb9bc87d8a23ae676048ea4',
                    Event(),True) as p:
            while not w.tick(p):
                pass
    finally:
        print(w.seq,w.x,w.y,w.yaw,w.history[-1])

