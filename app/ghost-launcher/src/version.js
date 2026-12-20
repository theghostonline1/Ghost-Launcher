// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// The one version: app.json's, in the console's XX.YYY.ZZZ form (02.000.001 is 2.0.1).
import app from '../app.json';
import {packageVersion} from './data/versions.js';

export const PACKAGE = app.version;
export const VERSION = packageVersion(PACKAGE);
export const TITLE_ID = app.titleId;
