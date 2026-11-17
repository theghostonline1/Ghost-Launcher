#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 theghostonline
# shots.sh <outdir>: a fresh fake console (tests/fake_console.py), Ghost Launcher's desktop preview, then a
# screenshot of every screen and state: the deal, the deck turning, each section, a project page with an
# update, the held Game Updater, a real install of PS5VR from theghostonline.dev, the queue, Library and
# Settings. Prints any JavaScript error the run logged.
set -e
export SHOTS=${1:?outdir}; mkdir -p "$SHOTS"
HERE=$(cd "$(dirname "$0")" && pwd); ROOT="$HERE/.."
REACT=${PS5_REACT:-$ROOT/ps5-react}
export PS5_DRIVE_SOCKET=${PS5_DRIVE_SOCKET:-/tmp/ghost-launcher.sock}
D() { python3 "$REACT/tools/ps5_drive.py" "$@" >/dev/null; }
shot() {
  python3 "$REACT/tools/ps5_drive.py" shot "$SHOTS/$1.bmp" full >/dev/null
  sips -s format png "$SHOTS/$1.bmp" --out "$SHOTS/$1.png" >/dev/null && sips -Z 1280 "$SHOTS/$1.png" >/dev/null
  rm -f -- "${SHOTS:?}/$1.bmp"; echo "$SHOTS/$1.png"
}
python3 "$ROOT/tests/fake_console.py" >/dev/null
D stop || true
LLVM_CONFIG=${LLVM_CONFIG:-/opt/homebrew/opt/llvm/bin/llvm-config} python3 "$REACT/tools/ps5_drive.py" start --app-dir "$ROOT/app/ghost-launcher" | tail -1
D wait 2300; shot 01-dealing
D wait 1600; shot 02-discover
D press right; D wait 140; shot 03-turning
D wait 900; for i in 1 2 3; do D press right; D wait 260; done; D wait 900; shot 04-turned
D focus tab:apps; D wait 1800; D focus deck:apps; D wait 600; shot 05-apps
D focus tab:vr; D wait 1800; D focus deck:vr; D wait 600; shot 06-vr
D focus tab:online; D wait 1800; D focus deck:online; D wait 600; shot 07-online
D press confirm; D wait 1600; shot 08-page-update
D press back; D wait 800
D focus tab:apps; D wait 1500; D focus deck:apps
for i in 1 2 3 4 5 6; do D press left; D wait 250; done; D wait 900; shot 09-apps-turned
D focus tab:discover; D wait 1200; D focus deck:discover
python3 "$ROOT/tests/deck_to.py" deck:discover PS5-Game-Updater
D wait 900; shot 10-held; D press confirm; D wait 1500; shot 11-held-page; D press back; D wait 700
python3 "$ROOT/tests/deck_to.py" deck:discover PS5VR
D wait 900; D press square; D wait 2500; shot 12-installing
D press triangle; D wait 900; shot 13-queue; D press back; D wait 600
D wait 20000; shot 14-installed
D focus tab:library; D wait 1500; shot 15-library
D focus tab:settings; D wait 1500; shot 16-settings
D focus side:about; D wait 900; shot 17-about
python3 "$REACT/tools/ps5_drive.py" logs | grep -iE "error|exception|uncaught" | grep -v "slow frame" | head -20 || true
