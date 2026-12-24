"""同梱サンプル専用。利用者のファイルは実行対象にしない。"""
from contextlib import contextmanager
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import sys
from winjob import child

ROOT=Path(__file__).resolve().parent
BINARY_HASH=None
FALLBACK="""import sys
print('READY sample',flush=True)
for i in range(5000):
    seq,distance,*rest=input().split()
    if int(seq)!=i: sys.exit(3)
    pwm=.2 if float(distance)<140 else 0.
    done=not pwm and i>3500
    print(i,pwm,pwm,0,0,1,int(done),0,flush=True)
    if done: break
else: sys.exit(5)
"""
LABEL='同梱C++サンプル' if BINARY_HASH else '内蔵Pythonサンプル'
DIGEST=BINARY_HASH or sha256(FALLBACK.encode()).hexdigest()


@contextmanager
def launch_sample(stop):
    with TemporaryDirectory() as tmp:
        if BINARY_HASH:
            data=(ROOT/'sample.exe').read_bytes()
            if sha256(data).hexdigest()!=BINARY_HASH:
                raise ValueError('同梱サンプルの内容が一致しません。配布物を再取得してください')
            path=Path(tmp)/'sample.exe'
            path.write_bytes(data)
            args=[str(path)]
        else:
            args=[sys.executable,'-I','-S','-c',FALLBACK]
        with child(args,tmp,stop,20) as p:
            if p.stdout.readline(64).strip()!=b'READY sample':
                raise RuntimeError('サンプルの起動失敗')
            yield p
