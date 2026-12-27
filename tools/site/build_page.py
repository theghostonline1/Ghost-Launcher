#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 theghostonline
"""Builds theghostonline1.github.io/Ghost-Launcher from the catalog: Ghost Launcher's page with its download and how
to install it, then every app in the catalog as a card (a fanned deck on a wide screen, a grid on a
phone), each linking to its repo. A held app (Game Updater until 13.60 has fpkg) shows greyed with why.

  python3 tools/site/build_page.py      reads tools/catalog/out/, writes tools/catalog/out/site/ (index.html, v1/ with the
                                        signed catalog and its art): what GitHub Pages serves
"""
import html
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools' / 'catalog' / 'out'
SITE = OUT / 'site'
HOME = 'https://theghostonline.dev'
SUBMIT = f'{HOME}/launcher/submit'   # the form talks to the hub on the same server


def repo_url(repo):
    return 'https://github.com/' + repo.removeprefix('github:')

LANES = {'apps': 'Apps', 'vr': 'PS VR2', 'online': 'Online'}

e = html.escape


def ago(iso):
    days = (datetime.now(timezone.utc) - datetime.fromisoformat(iso.replace('Z', '+00:00'))).days
    if days < 1:
        return 'today'
    if days < 2:
        return 'yesterday'
    if days < 14:
        return f'{days} days ago'
    if days < 60:
        return f'{days // 7} weeks ago'
    return f'{days // 30} months ago'


def mb(n):
    return f'{n / 1e6:.1f} MB' if n < 1e9 else f'{n / 1e9:.1f} GB'


def card(app, rotate=None):
    rel = (app.get('releases') or [None])[0]
    a, b = (app.get('wash') or ['#8466ff', '#5b3df0'])[:2]
    held = app.get('hold')
    icon = app.get('art', {}).get('icon')
    facts = [] if not rel else [rel['tag'].lstrip('v'), mb(sum(x.get('size', 0) for x in rel['assets'])), f"updated {ago(rel['date'])}"]
    style = f'--a:{a};--b:{b}' if not held else '--a:#4a4858;--b:#22212c'
    if rotate is not None:
        style += f';transform:translateX(-50%) rotate({rotate:.2f}deg)'
    return f'''<a class="card{' held' if held else ''}"{' tabindex="-1"' if rotate is not None else ''} href="{e(repo_url(app['repo']))}" style="{style}">
  <span class="suit">{e(LANES.get(app.get('lane'), ''))}</span>
  {f'<img src="v1/{e(icon)}" alt="" loading="lazy">' if icon else ''}
  <strong>{e(app.get('short') or app['name'])}</strong>
  <span class="tag">{e(held) if held else e(app.get('tagline', ''))}</span>
  <span class="facts">{e('  ·  '.join(facts))}</span>
</a>'''


def main():
    catalog = json.loads((OUT / 'catalog.json').read_text())
    store = catalog['store']
    latest = (store.get('releases') or [None])[0]
    icon = store.get('art', {}).get('icon', '')
    apps = catalog['apps']
    featured = [a for a in apps if a['id'] in catalog.get('featured', [])]
    rest = [a for a in apps if a not in featured]
    deck = featured + rest
    download = f"{repo_url(store['repo'])}/releases/latest"
    zipname = store['asset']
    version = f" {latest['tag'].lstrip('v')}" if latest else ''
    page = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ghost Launcher</title>
<meta name="description" content="A homebrew store for your PS5: every theghostonline app plus community homebrew, installed and kept up to date from the console.">
<link rel="icon" href="v1/{e(icon)}">
<style>
:root {{ --ink:#0d0c16; --panel:#17152a; --line:#ffffff1f; --snow:#f4f2fa; --soft:#d0cce6; --muted:#9b97b8; --accent:#8466ff; }}
* {{ box-sizing:border-box; }}
html, body {{ margin:0; overflow-x:hidden; background:var(--ink); color:var(--snow); font:16px/1.5 Inter, system-ui, -apple-system, "Segoe UI", sans-serif; }}
body {{ background:radial-gradient(1200px 700px at 70% -10%, #5b3df055, transparent 60%), radial-gradient(900px 600px at 0% 30%, #3d7dff2e, transparent 60%), var(--ink); min-height:100vh; }}
a {{ color:inherit; }}
.wrap {{ max-width:1180px; margin:0 auto; padding:0 24px; }}
nav {{ display:flex; align-items:center; gap:10px; padding:22px 0; font-weight:600; color:var(--soft); }}
nav a {{ text-decoration:none; }} nav a:hover {{ color:var(--snow); }}
.hero {{ display:grid; grid-template-columns:auto 1fr; gap:36px; align-items:center; padding:40px 0 10px; }}
.hero img {{ width:156px; height:156px; border-radius:36px; box-shadow:0 30px 80px #8466ff55; }}
h1 {{ font-size:56px; line-height:1.05; margin:0 0 12px; letter-spacing:-1px; }}
.lead {{ font-size:19px; color:var(--soft); max-width:640px; margin:0 0 24px; }}
.btns {{ display:flex; gap:12px; flex-wrap:wrap; }}
.btn {{ display:inline-flex; align-items:center; gap:10px; padding:13px 22px; border-radius:16px; font-weight:700; text-decoration:none; border:2px solid var(--line); background:#ffffff0d; }}
.btn.main {{ background:var(--accent); border-color:var(--accent); color:#fff; }}
.btn:hover {{ border-color:var(--snow); }}
.deck {{ position:relative; height:300px; margin:40px 0 150px; pointer-events:none; }}
.deck .card {{ position:absolute; left:50%; top:20px; transform-origin:50% 1700px; }}
.deck .card .tag, .deck .card .facts {{ display:none; }}
.card {{ width:184px; min-height:258px; border-radius:20px; padding:16px 14px; text-decoration:none; display:flex; flex-direction:column; align-items:center; gap:6px;
  background:linear-gradient(160deg, color-mix(in srgb, var(--a) 92%, var(--ink)), color-mix(in srgb, var(--b) 50%, var(--ink)) 55%, color-mix(in srgb, var(--b) 20%, var(--ink)));
  border:1px solid #ffffff26; box-shadow:0 18px 50px #0008; transition:transform .25s ease, box-shadow .25s ease; }}
.card img {{ width:104px; height:104px; border-radius:24px; margin:14px 0 6px; box-shadow:0 10px 24px #0007; }}
.card strong {{ font-size:17px; line-height:1.2; text-align:center; }}
.card .tag {{ font-size:12px; line-height:1.4; color:#ffffffc0; text-align:center; }}
.card .facts {{ margin-top:auto; padding-top:6px; font-size:11px; color:#ffffff99; text-align:center; }}
.card .suit {{ align-self:flex-start; font-size:10px; font-weight:800; letter-spacing:1.5px; text-transform:uppercase; color:#ffffffa0; height:0; }}
.card.held {{ filter:saturate(.2); }} .card.held img {{ opacity:.45; }} .card.held .tag {{ color:var(--soft); font-weight:600; }}
.steps {{ display:grid; grid-template-columns:repeat(3, 1fr); gap:16px; margin:40px 0; }}
.step {{ background:#ffffff08; border:1px solid var(--line); border-radius:20px; padding:20px 22px; }}
.step b {{ display:block; font-size:15px; color:var(--accent); margin-bottom:6px; }}
.step p {{ margin:0; color:var(--soft); }}
code {{ background:#ffffff14; padding:2px 6px; border-radius:6px; font-size:14px; }}
h2 {{ font-size:28px; margin:56px 0 18px; }}
.grid {{ display:grid; grid-template-columns:repeat(auto-fill, minmax(184px, 1fr)); gap:18px; justify-items:center; }}
.grid .card:hover {{ transform:translateY(-6px); box-shadow:0 24px 60px #0009; }}
footer {{ margin:70px 0 40px; display:flex; gap:12px; flex-wrap:wrap; color:var(--muted); align-items:center; }}
@media (max-width:820px) {{
  .hero {{ grid-template-columns:1fr; text-align:center; justify-items:center; }} .hero img {{ width:120px; height:120px; }}
  h1 {{ font-size:42px; }} .btns {{ justify-content:center; }} .deck {{ display:none; }} .steps {{ grid-template-columns:1fr; }}
}}
</style>
</head>
<body>
<div class="wrap">
<nav><a href="{HOME}/">theghostonline</a><span>/</span><span>Ghost Launcher</span></nav>
<section class="hero">
  <img src="v1/{e(icon)}" alt="">
  <div>
    <h1>Ghost Launcher</h1>
    <p class="lead">A homebrew store for your PS5. Every theghostonline app plus homebrew from other developers, installed and kept up to date from the console.</p>
    <div class="btns">
      <a class="btn main" href="{download}">Download{e(version)}</a>
      <a class="btn" href="{e(repo_url(store['repo']))}">Source</a>
      <a class="btn" href="https://discord.gg/U9zkVYfJMN">Discord</a>
      <a class="btn" href="{SUBMIT}">Add your app</a>
    </div>
  </div>
</section>
<div class="deck" aria-hidden="true">
{''.join(card(a, (i - (len(deck) - 1) / 2) * 5.2) for i, a in enumerate(deck))}
</div>
<div class="steps">
  <div class="step"><b>1. Download</b><p><code>{e(zipname)}</code> from the latest release.</p></div>
  <div class="step"><b>2. Copy it over</b><p>Unzip it and copy the <code>{e(store['titleId'])}</code> folder to <code>/data/homebrew</code>. ShadowMount+ puts it on your home screen.</p></div>
  <div class="step"><b>3. Open it</b><p>Pick an app and press Install. Updates show up on their own.</p></div>
</div>
<h2>In the launcher</h2>
<div class="grid">
{''.join(card(a) for a in apps)}
</div>
<footer>
  <a class="btn" href="https://buymeacoffee.com/theghostonline">Buy Me a Coffee</a>
  <a class="btn" href="https://ko-fi.com/theghostonline">Ko-fi</a>
</footer>
</div>
</body>
</html>
'''
    if SITE.exists():
        shutil.rmtree(SITE)
    (SITE / 'v1').mkdir(parents=True)
    for name in ('catalog.json', 'catalog.json.sig'):
        shutil.copy2(OUT / name, SITE / 'v1' / name)
    shutil.copytree(OUT / 'art', SITE / 'v1' / 'art')
    (SITE / 'index.html').write_text(page)
    print(f'{SITE / "index.html"} ({len(page) // 1024} KB, {len(apps)} apps)')


if __name__ == '__main__':
    main()
