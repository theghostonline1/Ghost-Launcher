// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// The community catalog's rules (app/ghost-launcher/src/data/community.js), with real Ed25519 signatures.
// node --test tests/test_community.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {trustOf, openSigned, scope} from '../app/ghost-launcher/src/data/community.js';

const {publicKey, privateKey} = crypto.generateKeyPairSync('ed25519');
const PUB = publicKey.export({format: 'der', type: 'spki'}).subarray(-32).toString('hex');
const other = crypto.generateKeyPairSync('ed25519');
const verify = (text, sig, pub) => crypto.verify(null, Buffer.from(text),
  crypto.createPublicKey({key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pub, 'hex')]), format: 'der', type: 'spki'}),
  Buffer.from(sig, 'hex'));
const sign = (payload, key = privateKey) => {
  const text = JSON.stringify(payload);
  return JSON.stringify({payload: text, sig: crypto.sign(null, Buffer.from(text), key).toString('hex')});
};
const SHA = 'a'.repeat(64);
const C1 = 'https://raw.githubusercontent.com/theghostonline1/Launcher-Community/main/';
const later = new Date(Date.now() + 86400e3).toISOString();
const CATALOG = {
  community: {pub: PUB, url: `${C1}community.json`, notAfter: later},
  store: {id: 'Ghost-Launcher', titleId: 'PPSA99490'},
  apps: [{id: 'Ghost-VR', titleId: 'PPSA99480', releases: [{tag: 'v1', assets: [{titleId: 'PPSA99480'}]}]}],
};
const trust = trustOf(CATALOG);

const app = (over = {}) => ({
  id: 'c-retro-box', repo: 'github:dev/retro-box', kind: 'app', titleId: 'RBOX00001', name: 'Retro Box', section: 'emulators',
  art: {icon: `${C1}art/c-retro-box/icon.png`, shots: [`${C1}art/c-retro-box/1.png`, 'https://evil.example/x.png']},
  releases: [{tag: 'v1.0', assets: [{name: 'RetroBox.zip', url: 'https://github.com/dev/retro-box/releases/download/v1.0/RetroBox.zip',
    size: 1000, sha256: SHA, install: 'app', titleId: 'RBOX00001'}]}],
  ...over,
});
const payload = apps => ({schema: 1, sequence: 3, apps, withdrawn: ['c-gone', 'Ghost-VR']});

test('trust comes only from a catalog that names a key that has not lapsed', () => {
  assert.equal(trust.pub, PUB);
  assert.equal(trust.art, C1);
  assert.equal(trustOf({...CATALOG, community: {...CATALOG.community, notAfter: '2020-01-01T00:00:00Z'}}), null);
  assert.equal(trustOf({...CATALOG, community: {...CATALOG.community, pub: 'zz'}}), null);
  assert.equal(trustOf({...CATALOG, community: undefined}), null);
});

test('a good signature opens the file; a wrong key or a changed payload does not', () => {
  const text = sign(payload([app()]));
  assert.equal(openSigned(text, PUB, verify).sequence, 3);
  assert.equal(openSigned(sign(payload([app()]), other.privateKey), PUB, verify), null);
  const outer = JSON.parse(text);
  outer.payload = outer.payload.replace('Retro Box', 'Retro Bux');
  assert.equal(openSigned(JSON.stringify(outer), PUB, verify), null);
  assert.equal(openSigned('not json', PUB, verify), null);
});

test('a good entry comes through cleaned, with only the fields a community app may have', () => {
  const {apps, withdrawn, dropped} = scope(payload([app({autoload: true, selfUpdates: true, lane: 'vr', featured: true})]), CATALOG, trust);
  assert.deepEqual(dropped, []);
  assert.equal(apps.length, 1);
  const a = apps[0];
  assert.equal(a.origin, 'community');
  assert.equal(a.autoload, undefined);
  assert.equal(a.selfUpdates, undefined);
  assert.equal(a.lane, undefined);
  assert.deepEqual(a.art.shots, [`${C1}art/c-retro-box/1.png`]);   // art only from the community folder
  assert.equal(a.links.repo, 'https://github.com/dev/retro-box');
  assert.deepEqual(withdrawn, ['c-gone']);                         // a first-party id can't be withdrawn from here
});

test('first-party ids and title IDs, and duplicates, are refused', () => {
  const {apps, dropped} = scope(payload([
    app({id: 'Ghost-VR'}),
    app({id: 'c-steal', titleId: 'PPSA99480'}),
    app({id: 'c-steal2', titleId: 'PPSA99490'}),
    app(),
    app({id: 'c-retro-box'}),
    app({id: 'c-clone'}),
  ]), CATALOG, trust);
  assert.deepEqual(apps.map(a => a.id), ['c-retro-box']);
  assert.deepEqual(dropped.map(d => d.why), ['not a community id', 'title ID missing or taken', 'title ID missing or taken', 'id taken', 'title ID missing or taken']);
});

test('files only from the entry\'s own GitHub releases, with a SHA-256, never a merge', () => {
  const bad = [
    {url: 'https://github.com/someone-else/retro-box/releases/download/v1.0/RetroBox.zip'},
    {url: 'https://evil.example/RetroBox.zip'},
    {install: 'merge'},
    {sha256: 'nope'},
    {titleId: 'PPSA99480'},
  ];
  for (const over of bad) {
    const base = app().releases[0].assets[0];
    const {apps, dropped} = scope(payload([app({releases: [{tag: 'v1.0', assets: [{...base, ...over}]}]})]), CATALOG, trust);
    assert.equal(apps.length, 0, JSON.stringify(over));
    assert.equal(dropped[0].why, 'no usable release');
  }
});

test('payloads get their own slot and are never set to start at boot', () => {
  const p = app({id: 'c-ftp', kind: 'payload', titleId: undefined, section: 'payloads',
    releases: [{tag: 'v2', assets: [{name: 'ftp.elf', url: 'https://github.com/dev/retro-box/releases/download/v2/ftp.elf',
      size: 50000, sha256: SHA, install: 'payload', slot: 'ghost-vr', autoload: 'recommended', owns: 'eboot.bin'}]}]});
  const {apps} = scope(payload([p]), CATALOG, trust);
  const asset = apps[0].releases[0].assets[0];
  assert.equal(asset.slot, 'c-ftp');
  assert.equal(asset.autoload, undefined);
  assert.equal(asset.owns, undefined);
  assert.equal(apps[0].checks.kernel, true);
});
