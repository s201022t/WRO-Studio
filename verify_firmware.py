"""A22 既存の許可済み版だけを作業領域へ展開して検証する。"""
from host import ROOT, VC
from winjob import child
from threading import Event
from pathlib import Path
import os,subprocess,shutil,zipfile,io,tempfile,sys

repo=ROOT.parent/'WRO2027'
commit='d43dae162d812ca2375943b61931ec5d2f73a606'
build=ROOT/'.build'
build.mkdir(exist_ok=True)
stop=Event()


def check(args,cwd,timeout):
    with child(args,cwd,stop,timeout) as p:
        text=p.communicate()[0].decode('utf8','replace')
        if p.returncode:
            print(text[-1600:])
            raise RuntimeError(p.returncode)
        print(text[-300:],flush=True)


with tempfile.TemporaryDirectory(dir=build) as tmp:
    root=Path(tmp)
    raw=subprocess.check_output(['git','-C',str(repo),'archive','--format=zip',commit,
                                 'Robot','Tests/motion.cpp','Tests/runtime.cpp'],timeout=20)
    zipfile.ZipFile(io.BytesIO(raw)).extractall(root)
    if 'cpp' in sys.argv:
        for name in ('motion','runtime'):
            (root/'test.cmd').write_text(f'@call "{VC}" >nul || exit /b 1\n'
                f'@cl /nologo /std:c++17 /EHsc /utf-8 /I Robot\\include Tests\\{name}.cpp && {name}.exe\n')
            check(['cmd.exe','/d','/c','test.cmd'],root,60)
    if 'pio' in sys.argv:
        cache=repo/'.cache/pio'
        robot=root/'Robot'
        core=build/'pio'
        core.mkdir(exist_ok=True)
        for directory in ['platforms/raspberrypi','packages/framework-arduinopico','packages/toolchain-rp2040-earlephilhower',
                          'packages/tool-picotool-rp2040-earlephilhower','packages/tool-pioasm-rp2040-earlephilhower',
                          'packages/tool-scons']:
            if not (core/directory).exists():
                shutil.copytree(cache/directory,core/directory)
        cache=core
        os.environ.update(PLATFORMIO_CORE_DIR=str(core),PLATFORMIO_PLATFORMS_DIR=str(cache/'platforms'),
            PLATFORMIO_PACKAGES_DIR=str(cache/'packages'),PLATFORMIO_SETTING_ENABLE_TELEMETRY='No',
            PLATFORMIO_SETTING_CHECK_PLATFORMIO_INTERVAL='0',PLATFORMIO_SETTING_CHECK_PLATFORMS_INTERVAL='0',
            PLATFORMIO_SETTING_CHECK_LIBRARIES_INTERVAL='0',PYTHONUTF8='1')
        shutil.copytree(repo/'Robot/.pio/libdeps/motion2350',robot/'.pio/libdeps/motion2350')
        check([str(repo/'.venv/Scripts/python.exe'),'-m','platformio','run','-e','motion2350','-j','4'],robot,300)

