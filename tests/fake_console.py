#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 theghostonline
"""A pretend console in the desktop preview's sandbox, so every store state can be seen on the Mac:

  Ghost VR a beta behind (update ready), LZ4 and Ghost Stream current, the HITMAN app and its two
  payloads a version behind with the game installed, 007's payload from before its app (no app yet),
  Payload Manager and ShadowMountPlus folders, an autoload list, and another store's app on Ghost Play's
  title ID.

  python3 tests/fake_console.py [--clean] [sandbox]   (default: ps5-react/.build/ghost-launcher/sandbox)
"""
import json
import shutil
import sys
from pathlib import Path

DEFAULT = Path(__file__).resolve().parents[1] / "ps5-react/.build/ghost-launcher/sandbox"
ICON = Path(__file__).resolve().parents[1] / "app/ghost-launcher/sce_sys/icon0.png"


def app(root, tid, version, name):
    folder = root / "data/homebrew" / tid
    (folder / "sce_sys").mkdir(parents=True, exist_ok=True)
    (folder / "sce_sys/param.json").write_text(json.dumps({"titleId": tid, "contentVersion": version,
        "localizedParameters": {"defaultLanguage": "en-US", "en-US": {"titleName": name}}}))
    (folder / "eboot.bin").write_bytes(b"\x7fELF fake")
    shutil.copy(ICON, folder / "sce_sys/icon0.png")


def slot(root, name, file):
    folder = root / "data/pldmgr/payloads/local" / name
    folder.mkdir(parents=True, exist_ok=True)
    (folder / file).write_bytes(b"\x7fELF fake " + file.encode())
    (folder / "meta.json").write_text(json.dumps({"schema": 2, "kind": "local", "filename": file,
        "installed_at": "2026-11-01T00:00:00+0000", "origin": "web_upload", "origin_detail": ""}))


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    root = Path(args[0]) if args else DEFAULT
    for part in ("data", "user", "mnt"):
        if (root / part).exists():
            shutil.rmtree(root / part)
    if "--clean" in sys.argv:
        print("clean console at", root)
        return
    app(root, "PPSA99480", "00.913.000", "Ghost VR Beta")
    app(root, "PPSA99420", "01.064.000", "LZ4 Compression")
    app(root, "PPSA99460", "01.000.000", "Ghost Stream")
    app(root, "PPSA99493", "01.050.000", "HITMAN 3 Online")
    # Another store's app on Ghost Play's title ID: the page offers Replace, never Open or Update.
    app(root, "PPSA99461", "01.020.000", "Media Box")
    slot(root, "hitman-server", "hitman-server-0.5.0.elf")
    slot(root, "hitman-qjs", "hitman-qjs-0.5.0.elf")
    slot(root, "bond-server", "bond-server-0.3.2.elf")
    (root / "data/pldmgr/autoload.txt").write_text("repo/shadowmountplus@e8cce5d1\nlocal/hitman-qjs\nlocal/hitman-server\n")
    for tid in ("PPSA16387", "PPSA11386"):
        (root / "user/app" / tid).mkdir(parents=True)
    (root / "data/shadowmount").mkdir(parents=True)
    (root / "data/shadowmount/config.ini").write_text("[general]\n")
    # The firmware the launcher believes it runs on (the user's console is on 13.60), for firmware gating.
    (root / "data/ghostlauncher").mkdir(parents=True, exist_ok=True)
    (root / "data/ghostlauncher/dev-firmware.txt").write_text("13.60\n")
    print("fake console at", root)


if __name__ == "__main__":
    main()
