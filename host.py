from pathlib import Path
import hashlib
import tempfile
from contextlib import contextmanager
from winjob import child
from collections import OrderedDict

_binaries=OrderedDict()

ROOT = Path(__file__).resolve().parent
from environment import compiler
VC=compiler()
HEADERS = 'control trajectory blend motion program line settings estimation'.split()


def snapshot(folder, program=None):
    if folder.is_file() and folder.suffix.lower()=='.zip':
        from zipfile import ZipFile
        with ZipFile(folder) as z:
            files={}
            for name in ['drive.cpp','drive.h','config.h','encoder.h','gyro.h','emergency.h']:
                member='WRO2027-main/src/'+name
                if z.getinfo(member).file_size>1024*1024: raise ValueError('参照ファイルが過大です')
                files[name]=z.read(member)
        for name in ('Arduino.h','CS.h','CytronMotorDriver.h','archive.cpp'):
            files['runner.cpp' if name=='archive.cpp' else name]=(ROOT/'hal'/name).read_bytes()
        files['selected.h']=program or b'void runRobot(){ line(100, 50); }'
        return fingerprint(files),files
    files = {name+'.h': (folder/(name+'.h')).read_bytes() for name in HEADERS}
    if program is not None:
        files['program.h'] = program
    files['runner.cpp'] = (ROOT/'runner.cpp').read_bytes()
    return fingerprint(files),files


def fingerprint(files):
    h = hashlib.sha256()
    for name, data in sorted(files.items()):
        h.update(name.encode()+len(data).to_bytes(8,'little')+data)
    return h.hexdigest()


@contextmanager
def launch(folder, trusted_hash, stop, synthetic=False, program=None):
    digest, files = snapshot(folder,program)
    if digest != trusted_hash:
        raise PermissionError('ソース変更のため信頼確認が必要です')
    if not VC: raise RuntimeError('MSVC未検出。Visual Studio Installerで「C++ によるデスクトップ開発」と Windows SDK を追加し再起動してください。')
    build = ROOT/'.build'
    build.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=build) as tmp:
        for name,data in files.items():
            (Path(tmp)/name).write_bytes(data)
        (Path(tmp)/'build.cmd').write_text(
            f'@chcp 65001 >nul\n@call "{VC}" >nul || exit /b 1\n'
            '@cl /I. /nologo /EHsc /std:c++17 /utf-8 /O2 /D_CRT_SECURE_NO_WARNINGS runner.cpp\n',encoding='utf8')
        if digest in _binaries:
            (Path(tmp)/'runner.exe').write_bytes(_binaries[digest])
            _binaries.move_to_end(digest)
        else:
            with child(['cmd.exe','/d','/c','build.cmd'],tmp,stop,40) as compiler:
                log=compiler.stdout.read(1024*1024+1)
                if len(log)>1024*1024:
                    raise RuntimeError('コンパイル出力が1 MiBを超えました')
                if compiler.wait():
                    raise RuntimeError("コンパイル失敗 "+log.decode('utf8','replace')[-3000:])
            binary=(Path(tmp)/'runner.exe').read_bytes()
            if len(binary)<=8*1024*1024:
                _binaries[digest]=binary
                if len(_binaries)>8:
                    _binaries.popitem(last=False)
        args = [str(Path(tmp)/'runner.exe')]
        if synthetic:
            args.append('synthetic')
        with child(args,tmp,stop,130) as p:
            msg = p.stdout.readline(256).decode().strip()
            if not msg.startswith('READY '):
                raise ValueError('制御プログラムの準備失敗 '+msg)
            yield p
