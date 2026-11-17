// Copyright (C) 2026 theghostonline
// SPDX-License-Identifier: GPL-3.0-or-later
// Renders the site's CSS tile faces at 512 px (square, no rounded corners) for the store catalog:
// projects with no app icon of their own (payloads) and the Coming soon tiles.
// usage: NODE_PATH=$(npm root -g) node tools/art/render_faces.js
const path = require('path');
const fs = require('fs');
const { chromium } = require('@playwright/test');
const OUT = path.join(__dirname, '..', 'catalog', 'art');
const tiles = [
  ['Hitman-PS5', '[id^="tg-tile-"][aria-label^="HITMAN 3 Online"]'],
  ['007-First-Light-PS5', '[id^="tg-tile-"][aria-label^="007 First Light Online"]'],
  ['GT7-PS5', '[id^="tg-tile-"][aria-label^="Gran Turismo 7 Online"]'],
  ['AstroBotVR2', '[id^="tg-tile-"][aria-label^="AstroBotVR2"]'],
  ['RE-Requiem-PSVR2', '[aria-label="Resident Evil Requiem, planned"]'],
  ['FC27-Online', '[aria-label="EA Sports FC 27 Online, planned"]'],
];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 }, deviceScaleFactor: 4, colorScheme: 'dark' });
  await page.goto('https://theghostonline.dev/', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: 'html,body,.full,.page-content,.tg-home{background:transparent!important}.tg-home::after{display:none}' +
    '.tg-tile,.tg-clip,.tg-face{border-radius:0!important}.tg-tile{transform:none!important;outline:none!important;box-shadow:none!important;transition:none!important}' +
    '.tg-badge,.tg-sweep{display:none!important}.tg-face.plan .tg-word{transform:scale(.84)}' });
  for (const [id, selector] of tiles) {
    const tile = page.locator(selector).first();
    await tile.scrollIntoViewIfNeeded();
    const clip = tile.locator('.tg-clip').first();
    const b = await clip.boundingBox();
    fs.mkdirSync(path.join(OUT, id), { recursive: true });
    await page.screenshot({ path: path.join(OUT, id, 'icon.png'), clip: { x: b.x, y: b.y, width: b.width, height: b.height } });
    console.log('face', id, Math.round(b.width * 4), 'px');
  }
  await browser.close();
})();
