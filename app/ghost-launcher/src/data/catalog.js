// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// The catalog: every project, its releases and how each asset installs. One signed file
// (theghostonline.dev/launcher/v1/catalog.json + .sig, Ed25519) that the app trusts only when the
// signature checks out against one of its two keys and its sequence isn't older than the last one it
// trusted. The app ships a signed copy (resources data/catalog), keeps the newest it has seen in
// /data/ghostlauncher/catalog, and shows whichever is newest at once while it checks for a newer one.
import {Crypto, DeviceInfo, FileSystem} from '@ps5-react/core';
import {request} from './net.js';
import {openSigned, scope, trustOf} from './community.js';
import {DATA_DIR, note, prefs} from './state.js';
import {compareTags} from './versions.js';
import {ICON_ASSETS, HERO_BUNDLED} from '../catalog-art.generated.js';

// The live key and the offline spare (tools/catalog/sign.mjs pub).
const KEYS = ['2cdaecda3dd38e91323b63d2f700a1245513f77169af6dc4dcfb892711fbb308',
  '4587d407dbf788bafe68d5b8e6deaef40e175aec6e4d425b4ea1eaa134a57f1e'];
export const STORE_BASE = 'https://theghostonline.dev/launcher/v1';
const SEED = '/app0/data/catalog';
const CACHE = `${DATA_DIR}/catalog`;
// A test machine can point the app at another catalog (the Mac preview's stub server).
const OVERRIDE = `${DATA_DIR}/dev-catalog-base.txt`;

function base() {
  try {
    const text = FileSystem.readFile(OVERRIDE).trim();
    if (/^https?:\/\//.test(text)) return text.replace(/\/+$/, '');
  } catch { /* no override */ }
  return STORE_BASE;
}

/** True on a test machine pointed at another catalog: nothing it does is counted on the live hub. */
export const isDevCatalog = () => base() !== STORE_BASE;

const verify = (text, sig) => KEYS.some(key => {
  try { return Crypto.verifyEd25519(text, String(sig).trim(), key); } catch { return false; }
});

function readSigned(dir) {
  try {
    const text = FileSystem.readFile(`${dir}/catalog.json`);
    const sig = FileSystem.readFile(`${dir}/catalog.json.sig`);
    if (!verify(text, sig)) { note(`catalog: ${dir} signature does not check out`); return null; }
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// --- store ---------------------------------------------------------------------------------------

let state = {catalog: null, origin: null, checking: false, error: null, checkedAt: 0,
  community: {apps: [], withdrawn: [], sequence: 0}};
const listeners = new Set();
const set = next => { state = {...state, ...next}; for (const listener of listeners) listener(); };
export const catalogState = () => state;
export const subscribeCatalog = listener => { listeners.add(listener); return () => listeners.delete(listener); };

/** The newest trusted catalog on the console, at once (bundled or cached). */
export function loadCatalog() {
  const seed = readSigned(SEED);
  const cached = readSigned(CACHE);
  const pick = cached && (!seed || cached.sequence >= seed.sequence) ? cached : seed;
  if (pick) set({catalog: pick, origin: pick === cached ? 'cache' : 'seed'});
  loadCommunity();
  return pick;
}

// The live catalog's ETag: a fetch that finds it unchanged is a 304 and the signature isn't fetched.
let etag = null;
const FETCH_TIMEOUT_MS = 20000;

async function fetchText(url, maxBytes, headers) {
  if (headers) {
    try { return await request(url, {maxBytes, headers}, FETCH_TIMEOUT_MS); } catch (error) {
      if (error.timeout) throw error;   // a header the engine refuses falls back to a plain fetch
    }
  }
  return request(`${url}?t=${Date.now()}`, {maxBytes}, FETCH_TIMEOUT_MS);
}

/** Fetches the live catalogs: first-party, then community. */
export async function refreshCatalog() {
  await refreshFirstParty();
  await refreshCommunity();
}

/** Fetches the live first-party catalog; keeps it only if signed and not older than the one in use. */
async function refreshFirstParty() {
  if (state.checking) return;
  set({checking: true, error: null});
  try {
    const url = `${base()}/catalog.json`;
    const body = await fetchText(url, 4 * 1024 * 1024, etag && state.origin === 'live' ? {'If-None-Match': etag} : null);
    if (body.status === 304) { set({checking: false, checkedAt: Date.now()}); return; }
    const sig = await fetchText(`${url}.sig`, 4096, null);
    if (!body.ok || !sig.ok) throw new Error(`catalog answered ${body.status}/${sig.status}`);
    const text = await body.text(), signature = await sig.text();
    if (!verify(text, signature)) throw new Error('the catalog signature does not check out');
    const next = JSON.parse(text);
    const current = state.catalog;
    if (current && next.sequence < current.sequence) throw new Error('the catalog is older than the one in use');
    etag = body.headers?.etag || null;
    if (current && next.sequence === current.sequence && state.origin === 'live') { set({checking: false, checkedAt: Date.now()}); return; }
    FileSystem.mkdir(CACHE, {recursive: true});
    FileSystem.writeFile(`${CACHE}/catalog.json.tmp`, text, {sync: true});
    FileSystem.writeFile(`${CACHE}/catalog.json.sig`, signature, {sync: true});
    FileSystem.rename(`${CACHE}/catalog.json.tmp`, `${CACHE}/catalog.json`);
    set({catalog: next, origin: 'live', checking: false, checkedAt: Date.now()});
  } catch (error) {
    note(`catalog: ${error.message}`);
    set({checking: false, error: error.message, checkedAt: Date.now()});
  }
}

// --- community apps (community.js has the rules) -------------------------------------------------

const COMMUNITY_CACHE = `${DATA_DIR}/community.json`;
const verifyWith = (text, sig, pub) => Crypto.verifyEd25519(text, sig, pub);
const NO_COMMUNITY = {apps: [], withdrawn: [], sequence: 0};

function useCommunity(payload, trust, origin) {
  const {apps: list, withdrawn, dropped} = scope(payload, state.catalog, trust);
  for (const d of dropped) note(`community: left out ${d.id || '?'} (${d.why})`);
  set({community: {apps: list, withdrawn, sequence: payload.sequence, origin}});
}

/** The cached community file, if the catalog in use still trusts its key. */
function loadCommunity() {
  const trust = trustOf(state.catalog);
  if (!trust) { set({community: NO_COMMUNITY}); return; }
  try {
    const payload = openSigned(FileSystem.readFile(COMMUNITY_CACHE), trust.pub, verifyWith);
    if (payload) useCommunity(payload, trust, 'cache');
  } catch { /* none cached yet */ }
}

async function refreshCommunity() {
  const trust = trustOf(state.catalog);
  if (!trust) { set({community: NO_COMMUNITY}); return; }
  try {
    // The Mac preview's stub server holds its own community.json next to the catalog.
    const url = base() === STORE_BASE ? trust.url : `${base()}/community.json`;
    const body = await fetchText(url, 4 * 1024 * 1024, null);   // the engine's ceiling
    if (!body.ok) throw new Error(`community answered ${body.status}`);
    const text = await body.text();
    const payload = openSigned(text, trust.pub, verifyWith);
    if (!payload) throw new Error('the community signature does not check out');
    if (payload.sequence < (state.community.sequence || 0)) throw new Error('the community file is older than the one in use');
    if (payload.sequence === state.community.sequence && state.community.origin === 'live') return;
    FileSystem.mkdir(DATA_DIR, {recursive: true});
    FileSystem.writeFile(`${COMMUNITY_CACHE}.tmp`, text, {sync: true});
    FileSystem.rename(`${COMMUNITY_CACHE}.tmp`, COMMUNITY_CACHE);
    useCommunity(payload, trust, 'live');
  } catch (error) {
    note(`community: ${error.message}`);
  }
}

// --- reading it ----------------------------------------------------------------------------------

export const catalog = () => state.catalog;
// The console's firmware as a number (13.60 -> 1360), read once; null when the engine can't tell.
let consoleFw;
const fwNumber = text => { const m = /^(\d{1,2})\.(\d{2})$/.exec(String(text || '')); return m ? Number(m[1]) * 100 + Number(m[2]) : null; };
export function consoleFirmware() {
  if (consoleFw === undefined) {
    // A test machine stands in for a console with dev-firmware.txt (tests/fake_console.py writes one).
    try { consoleFw = fwNumber(FileSystem.readFile(`${DATA_DIR}/dev-firmware.txt`).trim()); } catch { consoleFw = undefined; }
    if (consoleFw == null) { try { consoleFw = fwNumber(DeviceInfo.get()?.firmware); } catch { consoleFw = null; } }
  }
  return consoleFw;
}

/** An app whose firmware range leaves this console out is held, with the reason, like any held project. */
export function gate(app) {
  const fw = consoleFirmware(), min = fwNumber(app?.firmware?.min), max = fwNumber(app?.firmware?.max);
  if (app.hold || fw === null || (min === null && max === null)) return app;
  if (min !== null && fw < min) return {...app, hold: `Needs firmware ${app.firmware.min} or newer`};
  if (max !== null && fw > max) return {...app, hold: `Works up to firmware ${app.firmware.max}`};
  return app;
}

let merged = {first: null, community: null, list: []};
/** Every project: first-party, then community apps unless Settings hides them, firmware-gated. */
export function apps() {
  const first = state.catalog?.apps || [];
  const community = prefs.community === false ? NO_COMMUNITY.apps : state.community.apps;
  if (merged.first !== first || merged.community !== community) {
    merged = {first, community, list: (community.length ? [...first, ...community] : first).map(gate)};
  }
  return merged.list;
}
export const isCommunity = app => app?.origin === 'community';
export const withdrawnIds = () => state.community.withdrawn;
export const appById = id => apps().find(app => app.id === id) || (state.catalog?.store?.id === id ? storeApp() : null);
export const comingSoon = () => state.catalog?.soon || [];
export const lanes = () => state.catalog?.lanes || [];

// Sections (Emulators, Tools, ...) are catalog data. A catalog from before sections (the 1.0 seed)
// gets them from its lanes, so the app never shows an empty Browse.
const LANE_SECTION = {apps: 'tools', vr: 'vr', online: 'online'};
const FALLBACK_SECTIONS = [{id: 'media', name: 'Media', icon: 'play'}, {id: 'tools', name: 'Tools', icon: 'sliders'},
  {id: 'vr', name: 'PS VR2', icon: 'vr2'}, {id: 'online', name: 'Online', icon: 'globe'}];
export const sections = () => state.catalog?.sections?.length ? state.catalog.sections : FALLBACK_SECTIONS;
export const sectionOf = app => app?.section || LANE_SECTION[app?.lane] || 'tools';
export const sectionName = id => sections().find(s => s.id === id)?.name || '';
export const collections = () => state.catalog?.collections || [];

/** Total downloads over the releases the catalog keeps. */
export const downloadsOf = app => (app?.releases || []).reduce((n, r) => n + (r.downloads || 0), 0);

const fold = text => String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Apps matching every word of a query: name first, then author, section, tags and the short texts. */
export function search(query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored = [];
  for (const app of apps()) {
    const name = fold(app.name);
    // Everything but the name matches on word starts only ("gho" shouldn't find every theghostonline app).
    const rest = ` ${fold([app.short, app.author, sectionName(sectionOf(app)), ...(app.tags || []), app.tagline, app.titleId].join(' ')).replace(/[^a-z0-9]+/g, ' ')}`;
    let score = 0;
    for (const word of words) {
      if (name.startsWith(word)) score += 4;
      else if (name.includes(word)) score += 3;
      else if (rest.includes(` ${word}`)) score += 1;
      else { score = 0; break; }
    }
    if (score) scored.push({app, score});
  }
  return scored.sort((x, y) => y.score - x.score || x.app.name.localeCompare(y.app.name)).map(s => s.app);
}

/** Ghost Launcher itself as a catalog entry (its releases are its self-updates). */
export function storeApp() {
  const store = state.catalog?.store;
  return store ? {...store, name: 'Ghost Launcher', lane: 'apps', kind: 'app', wash: ['#8466ff', '#5b3df0'], self: true} : null;
}

/** Releases newest first; betas only when Settings allows them, or when the project only has betas. */
export function releasesOf(app) {
  const all = [...(app?.releases || [])].sort((a, b) => compareTags(b.tag, a.tag));
  if (prefs.betas) return all;
  const stable = all.filter(r => !r.pre);
  return stable.length ? stable : all;
}

export const latestOf = app => releasesOf(app)[0] || null;

/** The Ghost Launcher release to offer a build with this version and package version, or null. A release
 * that is this very package is never offered, whatever the build calls itself: 2.0.1 went out calling
 * itself 2.0.0 and offered 2.0.1 again after every update. */
export function storeUpdate(version, packaged) {
  const latest = latestOf(storeApp());
  if (!latest || compareTags(latest.tag, version) <= 0) return null;
  return latest.assets.some(a => a.install === 'app' && a.contentVersion === packaged) ? null : latest;
}

/** Total download size of a release's installable assets. */
export const sizeOf = release => (release?.assets || []).reduce((n, a) => n + (a.size || 0), 0);

/** The project's icon: baked into the app for catalog projects, else the server's copy. */
export function iconOf(app) {
  if (ICON_ASSETS[app?.id]) return ICON_ASSETS[app.id];
  const path = app?.art?.icon;
  return path ? {uri: artUrl(path)} : null;
}

/** A catalog art path (relative to the catalog, or a full URL) as a URL. */
export const artUrl = path => (/^https?:/.test(path) ? path : `${base()}/${path}`);

/** The project's screenshots, as image sources. */
export const shotsOf = app => (app?.screenshots || app?.art?.shots || []).map(path => ({uri: artUrl(path)}));

/** A local file for the GPU stage's backdrop (bundled with the app), or null. */
export function heroPathOf(app) {
  return app && HERE_HERO.has(app.id) ? `${SEED}/art/${app.id}/hero.jpg` : null;
}
const HERE_HERO = new Set(HERO_BUNDLED);

/** The project's page on the site, for QR codes. */
export const pageOf = app => (app?.origin === 'community' ? repoUrlOf(app) : `https://theghostonline.dev/launcher/${String(app?.id || '').toLowerCase()}/`);
export const repoUrlOf = app => app?.links?.repo || (app?.repo && !app.repo.startsWith('github:') ? `https://theghostonline.dev/${app.repo}` : null);
