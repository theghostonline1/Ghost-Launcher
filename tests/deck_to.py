#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 theghostonline
"""deck_to.py <deck focus key> <project id>: turns the deck in the running preview until that project's
card is in the middle (the deck's focus frame carries the middle card's key as its text)."""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

DRIVE = Path(os.environ.get("PS5_REACT", Path(__file__).resolve().parents[1] / "ps5-react")) / "tools/ps5_drive.py"


def drive(*args):
    return subprocess.run([sys.executable, str(DRIVE), *args], capture_output=True, text=True, check=True).stdout


def center(key):
    for record in json.loads(drive("snapshot", "--json")):
        if record.get("focusKey") == key:
            return record.get("text") or ""
    return None


def main():
    key, target = sys.argv[1], sys.argv[2]
    drive("focus", key)
    for _ in range(40):
        now = center(key)
        if now and target in now:
            return
        drive("press", "right")
        drive("wait", "260")
    sys.exit(f"{target} never came to the middle of {key} (last: {now})")


if __name__ == "__main__":
    main()
