#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 theghostonline
"""Builds Ghost Launcher for the console and packs dist/Ghost-Launcher-PPSA99490.zip (the PPSA99490 folder),
the way the server apps do: PS5 React's build, the home folder's path taken out of the ELF, signed as a
SELF, checked for personal paths, and verified by PS5 React's own check.

  python3 tools/release_app.py [--react <ps5-react checkout>] [--no-build]
"""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP_DIR = ROOT / 'app' / 'ghost-launcher'
HOME = os.path.expanduser('~').encode()
NEUTRAL = b'/Users/' + b'build'[:len(HOME) - 7].ljust(len(HOME) - 7, b'_')


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--react', type=Path, default=ROOT / 'ps5-react')
    ap.add_argument('--no-build', action='store_true')
    a = ap.parse_args()
    react = a.react.resolve()
    config = json.loads((APP_DIR / 'app.json').read_text())
    title, version = config['titleId'], '.'.join(str(int(n)) for n in config['version'].split('.'))
    if not a.no_build:
        env = {**os.environ, 'LLVM_CONFIG': os.environ.get('LLVM_CONFIG', '/opt/homebrew/opt/llvm/bin/llvm-config')}
        subprocess.run(['npm', 'run', 'build', '--', '--app-dir', str(APP_DIR)], cwd=react, check=True, env=env,
                       stdout=subprocess.DEVNULL)
    build = react / '.build' / APP_DIR.name / 'ps5'
    app = react / 'dist' / title
    tool = build / 'host/ps5-native-tool'
    clean = build / 'eboot.clean.elf'
    clean.write_bytes((build / 'eboot.elf').read_bytes().replace(HOME + b'/', NEUTRAL + b'/'))
    subprocess.run([tool, 'self', '--sign', '--in', clean, '--out', app / 'eboot.bin', '--magic', '0x1D3D154F'],
                   check=True, stdout=subprocess.DEVNULL)
    subprocess.run([tool, 'self', '--inspect', '--file', app / 'eboot.bin'], check=True, stdout=subprocess.DEVNULL)
    receipt_path = react / 'dist' / f'{title}.receipt.json'
    receipt = json.loads(receipt_path.read_text())
    receipt['files']['eboot.bin'] = sha(app / 'eboot.bin')
    receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')
    dist = ROOT / 'dist'
    dist.mkdir(exist_ok=True)
    out = dist / f'Ghost-Launcher-{title}.zip'
    tmp = out.with_suffix('.zip.tmp')
    leaks = []
    with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as package:
        for root, dirs, files in os.walk(app):
            dirs.sort()
            for f in sorted(files):
                if f.startswith('.'):
                    continue
                path = os.path.join(root, f)
                data = open(path, 'rb').read()
                if HOME in data or b'@hotmail' in data or b'@gmail' in data or b'@outlook' in data:
                    leaks.append(path)
                package.write(path, os.path.relpath(path, app.parent))
    if leaks:
        tmp.unlink()
        sys.exit('personal paths left in: ' + ', '.join(leaks))
    tmp.replace(out)
    shutil.copy2(out, react / 'dist' / f'{title}.zip')   # PS5 React's verify reads its own copy
    subprocess.run([sys.executable, react / 'tools/verify.py', title], cwd=react, check=True, stdout=subprocess.DEVNULL)
    print(f'Ghost Launcher {version}: {out} ({out.stat().st_size // 1024} KB, sha256 {sha(out)[:16]})')


if __name__ == '__main__':
    main()
