// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Updates, against the last catalog built (tools/catalog/out), or the one bundled with the app: every release of every app, put
// on a pretend console by the launcher and by hand, must be offered the newest release when it's behind and
// nothing when it isn't. Ghost Launcher must know its own version, and never offer the build it already is
// (2.0.1 called itself 2.0.0, so it offered 2.0.1 forever).
// node --test tests/test_updates.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {files} from './fake_core.mjs';

const DATA = new URL('../app/ghost-launcher/src/data/', import.meta.url);
const BUILT = new URL('../tools/catalog/out/catalog.json', import.meta.url);
const CATALOG = existsSync(BUILT) ? BUILT : new URL('../app/ghost-launcher/data/catalog/catalog.json', import.meta.url);
files.set('/app0/data/catalog/catalog.json', readFileSync(CATALOG, 'utf8'));
files.set('/app0/data/catalog/catalog.json.sig', 'x');

const catalog = await import(new URL('catalog.js', DATA));
const {scanApp} = await import(new URL('console.js', DATA));
const {isNewHere} = await import(new URL('install.js', DATA));
const {setReceipt} = await import(new URL('state.js', DATA));
const {isNewer, packageVersion} = await import(new URL('versions.js', DATA));
const {PACKAGE, VERSION} = await import(new URL('../version.js', DATA));
catalog.loadCatalog();

/** Puts one release on the pretend console, as the launcher does (a receipt) or by hand (none). */
function install(app, release, byLauncher) {
  for (const key of [...files.keys()]) if (/^\/data\/(homebrew|pldmgr)\//.test(key)) files.delete(key);
  const receipt = {tag: release.tag, assets: {}};
  for (const asset of release.assets) {
    if (asset.install === 'app') {
      receipt.folder = `/data/homebrew/${app.titleId}`;
      receipt.contentVersion = asset.contentVersion;
      files.set(`${receipt.folder}/sce_sys/param.json`, JSON.stringify({titleId: app.titleId, contentVersion: asset.contentVersion,
        localizedParameters: {'en-US': {titleName: asset.titleName}}}));
      if (app.detect?.versionFile) files.set(`${receipt.folder}/${app.detect.versionFile}`, release.tag.replace(/^v/, ''));
    } else if (asset.install === 'payload') {
      files.set(`/data/pldmgr/payloads/local/${asset.slot}/${asset.name}`, asset.sha256);
      files.set(`/data/pldmgr/payloads/local/${asset.slot}/meta.json`, JSON.stringify({filename: asset.name}));
    }
  }
  setReceipt(app.id, byLauncher ? receipt : null);
}

for (const app of [...catalog.apps(), catalog.storeApp()]) {
  if (app.hold) continue;
  const latest = catalog.latestOf(app);
  for (const release of catalog.releasesOf(app).filter(r => r.assets.some(a => a.install === 'app'))) {
    for (const byLauncher of [true, false]) {
      test(`${app.id} ${release.tag}, put there ${byLauncher ? 'by the launcher' : 'by hand'}`, () => {
        install(app, release, byLauncher);
        const status = scanApp(app);
        assert.equal(status.installed, true);
        assert.equal(status.tag, release.tag, 'the version it finds');
        assert.equal(status.updatable, isNewer(latest.tag, release.tag), `update to ${latest.tag} offered`);
        assert.equal(isNewHere(app, status.folder), false, 'an update never asks for a first launch\'s 2.1 GB');
      });
    }
  }
}

const store = catalog.storeApp();
const packageOf = release => release.assets.find(a => a.install === 'app').contentVersion;

test('every Ghost Launcher release reads its own version out of its package', () => {
  for (const release of store.releases) assert.equal(`v${packageVersion(packageOf(release))}`, release.tag);
  assert.equal(VERSION, packageVersion(PACKAGE));
});

test('Ghost Launcher is offered a newer release, and never the one it is', () => {
  const latest = catalog.latestOf(store);
  for (const release of store.releases) {
    const offer = catalog.storeUpdate(packageVersion(packageOf(release)), packageOf(release));
    assert.equal(offer?.tag || null, release === latest || release.tag === latest.tag ? null : latest.tag);
  }
  assert.equal(catalog.storeUpdate('0.0.1', packageOf(latest)), null, 'a build that has its own version wrong');
});

test('a new app, and another store\'s app on its title ID, still need room for a first launch', () => {
  const app = catalog.appById('Ghost-Play');
  install(app, catalog.latestOf(app), false);
  assert.equal(isNewHere(app, null), true);
  files.set('/data/homebrew/PPSA99461/sce_sys/param.json', JSON.stringify({titleId: 'PPSA99461', localizedParameters: {'en-US': {titleName: 'Media Box'}}}));
  assert.equal(isNewHere(app, '/data/homebrew/PPSA99461'), true);
});
