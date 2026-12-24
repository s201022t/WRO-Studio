"""許可したソースと合成例だけで Windows 用 ZIP を作る。"""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from hashlib import sha256
import tempfile, subprocess, sys, os

root=Path(__file__).resolve().parent
modules="""dots data_tool cad competition contacts environment evaluation host import_season line_network metrics
packages probe records route scene studio viewport winjob world test_dots test_diagnostics test_cad test_job test_packages
test_share test_route test_season test_ui test_world""".split()
files="""start.cmd setup.cmd python.cmd environment.cmd season.cmd requirements.txt
route.mjs portable.mjs bends.mjs runner.cpp hal/archive.cpp hal/Arduino.h hal/CS.h
hal/CytronMotorDriver.h docs/09_USAGE.md docs/03_DATA_FORMAT.md docs/05_VIDEO_CALIBRATION.md docs/11_SEASON.md docs/12_AI.md docs/13_LICENSES.md examples/fork.wproject""".split()
files += [x+'.py' for x in modules]
for name,ext in zip('robot field calibration run project'.split(),'wrobot wfield wcal wrun wproject'.split()):
    files.extend(['schemas/'+name+'.schema.json','examples/demo.'+ext])

def build():
    path=root/'dist'
    path.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=path) as tmp:
        out=Path(tmp)/'Studio.zip'
        with ZipFile(out,'w',ZIP_DEFLATED) as z:
            for name in sorted(files):
                src=root/name
                if src.resolve()!=src: raise ValueError(name)
                z.write(src,name)
        dest=path/('WRO-Studio-'+sha256(out.read_bytes()).hexdigest()[:16]+'.zip')
        if not dest.exists(): out.rename(dest)
        elif out.read_bytes()!=dest.read_bytes(): raise ValueError('既存データが異なります')
    print(dest.name,flush=True)
    if '--test' in sys.argv:
        with tempfile.TemporaryDirectory(prefix='配布 確認 ',dir=path) as tmp:
            with ZipFile(dest) as z: z.extractall(tmp)
            subprocess.run([sys.executable,'-m','unittest'],cwd=tmp,check=True,timeout=150,
                           env=dict(os.environ,PYTHONPATH=str(root/'.deps'),PYTHONUTF8='1'))

if __name__=='__main__': build()
