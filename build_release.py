"""許可したソースと合成例だけで Windows 用 ZIP を作る。"""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from hashlib import sha256
import tempfile, subprocess, sys, os

root=Path(__file__).resolve().parent
modules="""design_tokens first_run test_example dots data_tool cad competition contacts environment evaluation host import_season line_network metrics
packages probe records route scene studio viewport winjob world test_dots test_environment test_diagnostics test_cad test_job test_packages
test_share test_route test_season test_ui test_world""".split()
files="""sample.cpp start.cmd setup.cmd python.cmd environment.cmd season.cmd requirements.txt
route.mjs portable.mjs bends.mjs runner.cpp hal/archive.cpp hal/Arduino.h hal/CS.h
hal/CytronMotorDriver.h docs/09_USAGE.md docs/03_DATA_FORMAT.md docs/05_VIDEO_CALIBRATION.md docs/11_SEASON.md docs/12_AI.md docs/13_LICENSES.md examples/fork.wproject examples/wro-sample.wrobot""".split()
files += [x+'.py' for x in modules]
for name,ext in zip('robot field calibration run project'.split(),'wrobot wfield wcal wrun wproject'.split()):
    files.extend(['schemas/'+name+'.schema.json','examples/demo.'+ext])

def compile_example(tmp):
    from environment import compiler
    from winjob import child
    from threading import Event
    vc=compiler()
    if not vc: raise RuntimeError('配布サンプルの作成にMSVCが必要です')
    folder=Path(tmp)
    (folder/'sample.cpp').write_bytes((root/'sample.cpp').read_bytes())
    (folder/'make.cmd').write_text(f'@chcp 65001 >nul\n@call "{vc}" >nul || exit /b 1\ncl /nologo /utf-8 /O2 /MD /D_CRT_SECURE_NO_WARNINGS sample.cpp /link /Brepro',encoding='utf8')
    with child(['cmd.exe','/d','/c','make.cmd'],tmp,Event(),40) as p:
        output=p.communicate()[0]
        if p.returncode: raise RuntimeError(output.decode('utf8','replace')[-400:])
    return (folder/'sample.exe').read_bytes()


def pinned(data):
    return (root/'first_run.py').read_bytes().replace(b'BINARY_HASH=None',b'BINARY_HASH="'+sha256(data).hexdigest().encode()+b'"')


def build():
    path=root/'dist'
    path.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=path) as tmp:
        out=Path(tmp)/'Studio.zip'
        with ZipFile(out,'w',ZIP_DEFLATED) as z:
            binary=compile_example(tmp)
            z.writestr('sample.exe',binary)
            z.writestr('first_run.py',pinned(binary))
            for name in sorted(files):
                if name=='first_run.py': continue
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
