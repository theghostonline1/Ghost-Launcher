// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Ghost Launcher theme: the theghostonline purple for the chrome; each project brings its own two colours
// (the catalog's wash), which the GPU stage, the halo and the controller's light follow.
export default {theme: {extend: {
  colors: {
    ink: '#0d0c16', panel: '#16142a', raised: '#1f1c36', lifted: '#29254a', line: '#332e55',
    muted: '#9b97b8', soft: '#d0cce6', snow: '#f4f2fa',
    accent: '#8466ff', 'accent-lo': '#5b3df0', 'accent-hi': '#a08aff',
    good: '#4cc38a', warn: '#f5b82e', bad: '#ff5d73', gold: '#ffcb45',
  },
  fontFamily: {
    inter: './assets/Inter-Regular.ttf', mid: './assets/Inter-Medium.ttf',
    semi: './assets/Inter-SemiBold.ttf', heavy: './assets/Inter-Bold.ttf',
    display: './assets/Archivo-ExtraBold.ttf', title: './assets/Archivo-Bold.ttf',
  },
}}};
