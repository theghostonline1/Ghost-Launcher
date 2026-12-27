// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Community apps: community.json in the Launcher-Community repo on GitHub, made on the server by the launcher
// hub (deploy/launcher_hub.py) from developers' GitHub releases. Its key lives on the server, so the
// console trusts it only because the first-party catalog, signed on the Mac, names that key
// (catalog.community.pub) and says until when (notAfter).
//
// Even with a good signature, an entry only gets what a community app may have: an id of its own
// ("c-..."), never a first-party id or title ID, files only from its own repo's GitHub releases with a
// SHA-256 each, an app zip or a payload in its own slot, never started at boot and never put into
// another app's folder. Anything else in an entry is dropped, and an entry that breaks a rule is left
// out with the reason noted. Pure functions, so the rules are tested on the Mac (tests/test_community.mjs).

const HEX64 = /^[0-9a-f]{64}$/;
const HEX128 = /^[0-9a-f]{128}$/;
const ID = /^c-[a-z0-9][a-z0-9-]{0,62}$/;
const REPO = /^github:([\w.-]{1,100})\/([\w.-]{1,100})$/;
const TITLE = /^[A-Z]{4}\d{5}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const FIRMWARE = /^\d{1,2}\.\d{2}$/;
const SECTIONS = ['emulators', 'games', 'media', 'tools', 'payloads', 'vr', 'online', 'dev'];

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const strs = (v, count, n) => (Array.isArray(v) ? v.filter(s => typeof s === 'string' && s.trim()).slice(0, count).map(s => s.slice(0, n)) : []);

/** The key and address the signed first-party catalog gives for community apps, or null when it gives none or it has lapsed. */
export function trustOf(catalog, now = Date.now()) {
  const c = catalog?.community;
  if (!c || !HEX64.test(c.pub || '') || !/^https:\/\/[^/]+\/.+\.json$/.test(c.url || '')) return null;
  const until = Date.parse(c.notAfter || '');
  if (!(until > now)) return null;
  return {pub: c.pub, url: c.url, art: c.url.replace(/[^/]*$/, '')};
}

/** The community file ({payload, sig}) opened: the payload object if the signature checks out with pub, else null. */
export function openSigned(text, pub, verify) {
  let outer;
  try { outer = JSON.parse(text); } catch { return null; }
  if (typeof outer?.payload !== 'string' || !HEX128.test(outer.sig || '')) return null;
  let ok = false;
  try { ok = verify(outer.payload, outer.sig, pub); } catch { ok = false; }
  if (!ok) return null;
  try {
    const payload = JSON.parse(outer.payload);
    return payload && typeof payload.sequence === 'number' && Array.isArray(payload.apps) ? payload : null;
  } catch { return null; }
}

/** What the first-party catalog already uses: ids and title IDs a community entry can never take. */
function firstParty(catalog) {
  const ids = new Set(), titles = new Set();
  const take = app => {
    if (!app) return;
    if (app.id) ids.add(String(app.id).toLowerCase());
    if (app.titleId) titles.add(app.titleId);
    for (const r of app.releases || []) for (const a of r.assets || []) if (a.titleId) titles.add(a.titleId);
  };
  for (const app of catalog?.apps || []) take(app);
  take(catalog?.store);
  for (const s of catalog?.soon || []) take(s);
  return {ids, titles};
}

function cleanAsset(a, entry, prefix) {
  if (!a || typeof a !== 'object') return null;
  if (a.install !== entry.kind) return null;                       // app zips for apps, payloads for payloads, never 'merge'
  if (typeof a.url !== 'string' || !a.url.startsWith(prefix)) return null;
  if (!HEX64.test(a.sha256 || '') || !(a.size > 0) || typeof a.name !== 'string') return null;
  const out = {name: a.name.slice(0, 200), url: a.url, size: a.size, sha256: a.sha256, install: a.install};
  if (entry.kind === 'app') {
    if (a.titleId && a.titleId !== entry.titleId) return null;
    out.titleId = entry.titleId;
    if (typeof a.contentVersion === 'string') out.contentVersion = a.contentVersion.slice(0, 20);
    if (typeof a.titleName === 'string') out.titleName = a.titleName.slice(0, 128);
  } else {
    out.slot = entry.id;                                            // its own Payload Manager slot; autoload is the player's choice
  }
  return out;
}

function cleanArt(art, base) {
  const ok = u => typeof u === 'string' && u.startsWith(base) && !u.includes('..');
  const out = {};
  if (ok(art?.icon)) out.icon = art.icon;
  const shots = (art?.shots || []).filter(ok).slice(0, 6);
  if (shots.length) out.shots = shots;
  return out;
}

/**
 * The community payload held to the rules above, against the first-party catalog in use.
 * Returns {apps, withdrawn, dropped: [{id, why}]}.
 */
export function scope(payload, catalog, trust) {
  const {ids, titles} = firstParty(catalog);
  const seen = new Set(), seenTitles = new Set(), apps = [], dropped = [];
  for (const e of payload?.apps || []) {
    const id = typeof e?.id === 'string' ? e.id : '';
    const why = (() => {
      if (!ID.test(id)) return 'not a community id';
      if (ids.has(id) || seen.has(id)) return 'id taken';
      if (!REPO.test(e.repo || '')) return 'not a GitHub repo';
      if (e.kind !== 'app' && e.kind !== 'payload') return 'unknown kind';
      if (e.kind === 'app' && (!TITLE.test(e.titleId || '') || titles.has(e.titleId) || seenTitles.has(e.titleId))) return 'title ID missing or taken';
      return null;
    })();
    if (why) { dropped.push({id, why}); continue; }
    const [, owner, name] = e.repo.match(REPO);
    const prefix = `https://github.com/${owner}/${name}/releases/download/`;
    const entry = {id, kind: e.kind, titleId: e.kind === 'app' ? e.titleId : undefined};
    const releases = [];
    for (const r of Array.isArray(e.releases) ? e.releases.slice(0, 10) : []) {
      if (typeof r?.tag !== 'string') continue;
      const assets = (r.assets || []).map(a => cleanAsset(a, entry, prefix)).filter(Boolean);
      if (!assets.length) continue;
      releases.push({tag: r.tag.slice(0, 60), pre: !!r.pre, date: str(r.date, 40), notes: str(r.notes, 2400),
        downloads: Number(r.downloads) || 0, assets: e.kind === 'app' ? assets.slice(0, 1) : assets.slice(0, 4)});
    }
    if (!releases.length) { dropped.push({id, why: 'no usable release'}); continue; }
    const fw = e.firmware && typeof e.firmware === 'object' ? e.firmware : {};
    const app = {
      id, origin: 'community', repo: e.repo, kind: e.kind,
      name: str(e.name, 60) || name, short: str(e.short, 80), tagline: str(e.tagline, 80), author: str(e.author, 60) || owner,
      section: SECTIONS.includes(e.section) ? e.section : (e.kind === 'payload' ? 'payloads' : 'tools'),
      wash: Array.isArray(e.wash) && e.wash.length === 2 && e.wash.every(c => COLOR.test(c)) ? e.wash : ['#8466ff', '#5b3df0'],
      about: strs(e.about, 4, 1200), highlights: strs(e.highlights, 6, 120), needs: strs(e.needs, 6, 120),
      license: str(e.license, 40) || null, stars: Number(e.stars) || 0, verified: e.verified === true,
      addedBy: e.addedBy === 'developer' ? 'developer' : 'theghostonline',
      firmware: {min: FIRMWARE.test(fw.min || '') ? fw.min : undefined, max: FIRMWARE.test(fw.max || '') ? fw.max : undefined},
      checks: {kernel: e.kind === 'payload', vt: e.checks?.vt && typeof e.checks.vt === 'object' ? e.checks.vt : null},
      art: cleanArt(e.art, trust.art),
      links: {repo: `https://github.com/${owner}/${name}`},
      releases,
    };
    if (e.kind === 'app') app.titleId = e.titleId;
    seen.add(id);
    if (app.titleId) seenTitles.add(app.titleId);
    apps.push(app);
  }
  const withdrawn = (payload?.withdrawn || []).filter(id => typeof id === 'string' && ID.test(id));
  return {apps, withdrawn, dropped};
}
