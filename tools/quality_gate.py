"""Scoped local/CI gates. No automatic installation or untrusted C++ execution."""
from __future__ import annotations
import argparse
from datetime import datetime, timezone
import importlib.util
import json
import os
from pathlib import Path
import platform
import re
import shutil
import signal
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / 'tools/quality_gates.json'


def load():
    doc = json.loads(MANIFEST.read_text(encoding='utf-8'))
    ids = [g['id'] for g in doc['gates']]
    if len(set(ids)) != len(ids):
        raise ValueError('duplicate gate IDs')
    return doc['gates']


def selected(gates, scopes):
    return [g for g in gates if 'all' in scopes or set(g['scopes']) & set(scopes)]


def prerequisites(g, trust):
    if g.get('windows') and sys.platform != 'win32':
        return 'Windows required'
    if g.get('trusted_motion') and not trust:
        return 'explicit --trusted-motion required; existing probe checks source fingerprint'
    for module in g.get('modules', []):
        if importlib.util.find_spec(module) is None:
            return f'missing Python module: {module}'
    for exe in g.get('executables', []):
        if not shutil.which(exe):
            return f'missing executable: {exe}'
    for path in g.get('files', []):
        if not (ROOT / path).is_file():
            return f'missing fixture: {path}'
    if g.get('tk'):
        try:
            import tkinter as tk
            root = tk.Tk()
            root.withdraw()
            root.destroy()
        except Exception as exc:
            return f'no Tk display: {exc}'
    return ''


def git(*args):
    try:
        return subprocess.check_output(['git', *args], cwd=ROOT, text=True, timeout=5).strip()
    except (OSError, subprocess.SubprocessError):
        return 'unknown'


def tail(path, limit=3000):
    with open(path, 'rb') as file:
        file.seek(max(0, path.stat().st_size - limit))
        return file.read().decode('utf-8', 'replace')


def execute(g, out, trust=False):
    command = [sys.executable if x == '{python}' else x for x in g['command']]
    row = dict(id=g['id'], command=command, status='BLOCKED', seconds=0, acceptance=g['acceptance'])
    reason = prerequisites(g, trust)
    if reason:
        return dict(row, reason=reason)
    path = out / (g['id'] + '.log')
    env = dict(os.environ, PYTHONUTF8='1', PYTHONUNBUFFERED='1', WRO_QUALITY_OUTPUT=str(out))
    start = time.monotonic()
    reason = ''
    try:
        with path.open('wb') as log:
            proc = subprocess.Popen(command, cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT,
                                    start_new_session=os.name != 'nt',
                                    creationflags=subprocess.CREATE_NEW_PROCESS_GROUP if os.name == 'nt' else 0)
            try:
                code = proc.wait(timeout=g['timeout'])
            except (subprocess.TimeoutExpired, KeyboardInterrupt) as exc:
                if os.name == 'nt':
                    subprocess.run(['taskkill','/F','/T','/PID',str(proc.pid)], stdout=log, stderr=log, timeout=15)
                else:
                    os.killpg(proc.pid, signal.SIGKILL)
                proc.wait(timeout=10)
                if isinstance(exc, KeyboardInterrupt):
                    raise
                code, reason = 124, 'timeout'
    except (OSError, subprocess.SubprocessError) as exc:
        code, reason = 1, str(exc)
    row.update(seconds=round(time.monotonic()-start, 3), log=path.name, returncode=code)
    if code:
        return dict(row, status='FAIL', reason=reason or 'nonzero exit')
    if g.get('unittest') and re.search(r'OK \(skipped=\d+\)', tail(path)):
        return dict(row, reason='one or more unit tests skipped; see log')
    if g.get('visual_review'):
        return dict(row, reason='screenshots captured; independent visual review pending')
    if g.get('fps'):
        # Existing benchmark prints 2D/3D fps p5/50/95 numpy arrays. Require both rows.
        content = path.read_text(encoding='utf-8', errors='replace')
        actual = dict((view,float(median)) for view,median in re.findall(
            r'(2D|3D) fps p5/50/95\s*\[\s*[\d.]+\s+([\d.]+)\s+[\d.]+\s*\]',content))
        row['median_fps'] = actual
        if any(actual.get(view,0) < target for view,target in g['fps'].items()):
            return dict(row, status='FAIL', reason='median FPS below target or missing metrics')
    return dict(row, status='PASS')


def main(argv=None):
    gates = load()
    scopes = sorted({s for gate in gates for s in gate['scopes']} | {'all'})
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--scope', action='append', choices=scopes)
    parser.add_argument('--list', action='store_true')
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--trusted-motion', action='store_true', help='only run existing fingerprint-pinned MOTION probes on a trusted local PC')
    args = parser.parse_args(argv)
    chosen = selected(gates, args.scope or ['portable'])
    if args.list or args.dry_run:
        for g in gates if args.list else chosen:
            print(g['id'], ','.join(g['scopes']), ' '.join(g['command']))
        return 0
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    out = ROOT / '.build' / 'quality' / stamp
    out.mkdir(parents=True, exist_ok=False)
    report = dict(utc=stamp, commit=git('rev-parse','HEAD'), dirty=git('status','--porcelain'),
                  platform=platform.platform(), python=sys.version.split()[0], results=[])
    def save():
        (out/'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    save()
    for gate in chosen:
        print(f"RUN {gate['id']}", flush=True)
        row = execute(gate, out, args.trusted_motion)
        report['results'].append(row)
        save()
        print(f"{row['status']} {row['id']} {row['seconds']}s {row.get('reason','')}", flush=True)
        if row['status']=='FAIL' and row.get('log'):
            print(tail(out/row['log']), flush=True)
    print(f'Evidence: {out.relative_to(ROOT)}')
    statuses = {r['status'] for r in report['results']}
    return 1 if 'FAIL' in statuses else 2 if 'BLOCKED' in statuses else 0


if __name__ == '__main__':
    sys.exit(main())
