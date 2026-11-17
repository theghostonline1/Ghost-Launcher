// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// The one version: app.json's, in the console's XX.YYY.ZZZ form (01.000.000 is 1.0.0).
import app from '../app.json';

const [major, minor] = app.version.split('.').map(Number);
export const VERSION = `${major}.${Math.floor(minor / 100)}.${minor % 100}`;
export const TITLE_ID = app.titleId;
