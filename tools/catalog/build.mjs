#!/usr/bin/env node
// Copyright (C) 2026 theghostonline
// SPDX-License-Identifier: GPL-3.0-or-later
// Builds out/catalog.json from catalog.src.json and the live releases on GitHub:
// tags, dates, sizes, download counts, SHA-256 from each release's SHA256SUMS, and the
// contentVersion and title ID inside each app zip (read with HTTP Range, cached by SHA-256).
// moved.json has the dates and download counts the releases had on theghostonline.dev before 2026-12-27.
// Usage: node tools/catalog/build.mjs [--offline]   (sign afterwards with sign.mjs)
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir, readFile, writeFile, copyFile, readdir} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readZipEntry} from './zipmeta.mjs';
import {compareTags, packageVersion} from '../../app/ghost-launcher/src/data/versions.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'out');
const CACHE = join(HERE, '.cache');
const ART = join(HERE, 'art');
const KEEP_RELEASES = 8;
const src = JSON.parse(await readFile(join(HERE, 'catalog.src.json'), 'utf8'));
const UA = {'User-Agent': 'ghost-launcher-catalog'};

const moved = JSON.parse(await readFile(join(HERE, 'moved.json'), 'utf8'));
// With gh's login GitHub answers 5,000 calls an hour, without it 60.
const LOGIN = (() => { try { return {Authorization: `Bearer ${execFileSync('gh', ['auth', 'token'], {encoding: 'utf8'}).trim()}`}; } catch { return {}; } })();

// A repo is "github:owner/name" (what the app and its community apps use too).
async function api(path) {
  const response = await fetch(`https://api.github.com${path.replace('/repos/github:', '/repos/')}`, {headers: {...UA, ...LOGIN}});
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

export function glob(pattern, name) {
  const re = new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
  return re.test(name);
}

export function parseSums(text) {
  const sums = {};
  for (const line of text.split('\n')) {
    const m = /^([0-9a-f]{64})\s+\*?(\S+)\s*$/.exec(line.trim());
    if (m) sums[m[2]] = m[1];
  }
  return sums;
}

function trimNotes(body) {
  const text = (body || '').replace(/\r/g, '').trim();
  return text.length > 2400 ? text.slice(0, 2400).replace(/\s+\S*$/, '') + ' ...' : text;
}

const zipCache = existsSync(join(CACHE, 'zipmeta.json')) ? JSON.parse(await readFile(join(CACHE, 'zipmeta.json'), 'utf8')) : {};

async function appMeta(asset) {
  if (zipCache[asset.sha256]) return zipCache[asset.sha256];
  const bytes = await readZipEntry(asset.url, asset.size, 'sce_sys/param.json');
  if (!bytes) return null;
  const param = JSON.parse(bytes.toString('utf8'));
  const meta = {titleId: param.titleId || null, contentVersion: param.contentVersion || null,
    name: param.localizedParameters?.['en-US']?.titleName || param.localizedParameters?.defaultLanguage && param.localizedParameters[param.localizedParameters.defaultLanguage]?.titleName || null};
  zipCache[asset.sha256] = meta;
  return meta;
}

async function releasesOf(entry) {
  const list = await api(`/repos/${entry.repo}/releases?per_page=${KEEP_RELEASES + 4}`);
  if (!list) return [];
  const before = moved[entry.repo.split('/')[1]] || {};
  const out = [];
  for (const release of list.filter(r => !r.draft && /^v?\d/.test(r.tag_name)).slice(0, KEEP_RELEASES)) {
    const sumsAsset = release.assets.find(a => a.name === 'SHA256SUMS');
    const sums = sumsAsset ? parseSums(await (await fetch(sumsAsset.browser_download_url, {headers: UA})).text()) : {};
    const assets = [];
    for (const a of release.assets) {
      if (a.name === 'SHA256SUMS') continue;
      const recipe = (entry.assets || []).find(r => glob(r.match, a.name));
      if (!recipe) { console.warn(`  ${entry.id} ${release.tag_name}: ${a.name} matches no recipe, left out`); continue; }
      if (recipe.install === 'skip') continue;
      const asset = {name: a.name, url: a.browser_download_url, size: a.size, sha256: sums[a.name] || null,
        install: recipe.install};
      for (const key of ['slot', 'autoload', 'engine', 'why', 'owns']) if (recipe[key] !== undefined) asset[key] = recipe[key];
      if (!asset.sha256) console.warn(`  ${entry.id} ${release.tag_name}: ${a.name} has no SHA-256, not installable`);
      if (asset.install === 'app' && asset.sha256) {
        try {
          const meta = await appMeta(asset);
          if (meta) { asset.titleId = meta.titleId; asset.contentVersion = meta.contentVersion; if (meta.name) asset.titleName = meta.name; }
        } catch (error) { console.warn(`  ${entry.id} ${release.tag_name}: param.json unreadable (${error.message})`); }
      }
      assets.push(asset);
    }
    out.push({
      tag: release.tag_name,
      pre: !!release.prerelease,
      date: before[release.tag_name]?.[0] || release.published_at,
      notes: trimNotes(release.body),
      downloads: release.assets.reduce((n, a) => n + (a.download_count || 0), before[release.tag_name]?.[1] || 0),
      assets,
    });
  }
  return out;
}

async function artFor(id) {
  const dir = join(ART, id);
  if (!existsSync(dir)) return null;
  const art = {};
  for (const file of await readdir(dir)) {
    const m = /^(icon|hero|logo|shot\d+)\.(png|jpg)$/.exec(file);
    if (!m) continue;
    const bytes = await readFile(join(dir, file));
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 10);
    await mkdir(join(OUT, 'art', id), {recursive: true});
    await copyFile(join(dir, file), join(OUT, 'art', id, file));
    const url = `art/${id}/${file}?v=${hash}`;
    if (m[1].startsWith('shot')) (art.shots ||= []).push(url);
    else art[m[1]] = url;
  }
  if (art.shots) art.shots.sort();
  return art;
}

const previous = existsSync(join(OUT, 'catalog.json')) ? JSON.parse(await readFile(join(OUT, 'catalog.json'), 'utf8')) : null;
await mkdir(OUT, {recursive: true});
await mkdir(CACHE, {recursive: true});

const apps = [];
for (const entry of src.apps) {
  console.log(`${entry.id}`);
  const releases = await releasesOf(entry);
  const {assets, ...fields} = entry;
  apps.push({...fields, art: await artFor(entry.id), releases});
}
const storeReleases = await releasesOf({...src.store, assets: [{match: src.store.asset, install: 'app'}]});
// The launcher reads its own version out of its package: one that disagrees with its release would offer
// itself on every start (2.0.1 did), so such a release never reaches the catalog.
const own = storeReleases.slice().sort((a, b) => compareTags(b.tag, a.tag))[0];
const packaged = own?.assets.find(a => a.install === 'app')?.contentVersion;
if (own && (!packaged || compareTags(own.tag, packageVersion(packaged)) !== 0)) {
  console.error(`Ghost Launcher ${own.tag} has package version ${packaged}: the catalog is not rebuilt`);
  process.exit(1);
}
const catalog = {
  schema: src.schema,
  sequence: (previous?.sequence || 0) + 1,
  generated: new Date().toISOString(),
  site: src.site,
  lanes: src.lanes,
  sections: src.sections,
  collections: src.collections || [],
  // The community catalog's key (on the server, deploy/launcher_hub.py). This file is signed on the Mac, so
  // naming the key here is what makes the console trust community.json; it lapses unless a publish renews it.
  community: src.community && {...src.community, notAfter: new Date(Date.now() + 180 * 86400e3).toISOString()},
  featured: src.featured,
  store: {...src.store, art: await artFor(src.store.id), releases: storeReleases},
  apps,
  soon: src.soon,
};
await writeFile(join(CACHE, 'zipmeta.json'), JSON.stringify(zipCache, null, 1));
await writeFile(join(OUT, 'catalog.json'), JSON.stringify(catalog));
console.log(`catalog: ${apps.length} projects, sequence ${catalog.sequence}, ${JSON.stringify(catalog).length} bytes`);
