// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Ghost Launcher: every theghostonline project, installed and kept up to date from the console. The
// splash, then the launcher lit by whatever project has focus (GPU stage), the top bar's tabs (Discover
// holds the deck of cards, Browse every section as a grid, Library, Settings), Search on Options, project
// pages, the download queue and Ghost Launcher's own updates.
import {useCallback, useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {AppRegistry, View, AnimatePresence, Notifications, useController} from '@ps5-react/core';
import {Splash} from './splash.jsx';
import {useFeedback, play, done as doneSound, welcome, duckMusic, startMusic} from './sounds.js';
import {Navigator} from './src/ui/nav.jsx';
import {TopBar} from './src/ui/topbar.jsx';
import {FocusBridge, focusKey, focusedKey} from './src/ui/focus.jsx';
import {Backdrop, HaloFollower, hasStage} from './src/ui/stage.jsx';
import {Toast, useToast} from './src/ui/kit.jsx';
import {HomeScreen} from './src/screens/home.jsx';
import {LibraryScreen} from './src/screens/library.jsx';
import {BrowseScreen} from './src/screens/browse.jsx';
import {SearchScreen} from './src/screens/search.jsx';
import {SettingsScreen} from './src/screens/settings.jsx';
import {AppScreen, ShotScreen, VersionsScreen} from './src/screens/app.jsx';
import {SelfUpdate} from './src/screens/selfupdate.jsx';
import {DownloadsPanel} from './src/screens/downloads.jsx';
import {appEvents, showToast} from './src/app/events.js';
import {enqueue, getJobs, subscribeJobs} from './src/data/jobs.js';
import {apps, loadCatalog, refreshCatalog, storeApp} from './src/data/catalog.js';
import {ROOTS, scanConsole} from './src/data/console.js';
import {sweepTrash} from './src/data/files.js';
import {autoUpdates, note, prefs} from './src/data/state.js';
import {VERSION} from './src/version.js';

const SCREENS = {
  discover: HomeScreen, browse: BrowseScreen, library: LibraryScreen, settings: SettingsScreen,
  app: AppScreen, versions: VersionsScreen, search: SearchScreen, shot: ShotScreen,
};

// A finished job chimes, says so, and (when the page isn't open) dips the music under the chime.
function JobWatch() {
  const jobs = useSyncExternalStore(subscribeJobs, getJobs);
  const seen = useRef(new Set());
  useEffect(() => {
    for (const job of jobs) {
      if (seen.current.has(job.id) || (job.state !== 'done' && job.state !== 'failed')) continue;
      seen.current.add(job.id);
      if (job.state === 'done' && job.appId === storeApp()?.id) {
        appEvents.emit('self-updated');
      } else if (job.state === 'done') {
        const what = job.action === 'remove' ? 'is removed' : job.action === 'rollback' ? 'is rolled back'
          : job.action === 'update' ? 'is updated' : 'is installed';
        showToast(`${job.name} ${what}`);
        if (job.action !== 'remove') {
          play(doneSound);
          duckMusic();
          try { Notifications.show(`${job.name} ${what}`, 'Ghost Launcher'); } catch { /* a nicety */ }
        }
      } else if (job.error !== 'Cancelled') {
        showToast(`${job.name}: ${job.error}`, {error: true});
      }
    }
  }, [jobs]);
  return null;
}

function Shell() {
  const [toast, show] = useToast();
  const [panel, setPanel] = useState(null);
  const [cover, setCover] = useState(false);
  const returnTo = useRef(null);
  useFeedback();
  useEffect(() => appEvents.on('toast', ({message, error}) => show(message, {error})), [show]);
  useEffect(() => appEvents.on('cover', on => setCover(Boolean(on))), []);
  useEffect(() => appEvents.on('panel', name => {
    returnTo.current = focusedKey();
    setPanel(name);
  }), []);
  useEffect(() => {
    play(welcome);
    startMusic();
    refreshCatalog().then(() => scanConsole()).then(scan => {
      appEvents.emit('self-check', {manual: false});
      autoUpdate(scan);
    });
  }, []);
  // While the launcher is open the catalog is checked again every 15 minutes (a 304 when nothing
  // changed), so new apps and updates show up without a restart.
  useEffect(() => {
    const id = setInterval(() => { refreshCatalog().then(() => scanConsole()).then(autoUpdate); }, 15 * 60 * 1000);
    return () => clearInterval(id);
  }, []);
  useController(action => { if (action === 'touchpad') appEvents.emit('panel', 'downloads'); });
  const closePanel = useCallback(() => {
    setPanel(null);
    const key = returnTo.current;
    setTimeout(() => { if (key) focusKey(key); }, 30);
  }, []);
  const chrome = useCallback((tab, select) => <TopBar tab={tab} onSelect={select} />, []);
  const frosted = (Boolean(panel) || cover) && hasStage();
  return (
    <View className="absolute inset-0">
      <Backdrop />
      <FocusBridge />
      <HaloFollower />
      <View className={frosted ? 'hidden' : 'absolute inset-0'}>
        <Navigator screens={SCREENS} chrome={chrome}>
          <JobWatch />
        </Navigator>
      </View>
      {panel === 'downloads' ? <DownloadsPanel onClose={closePanel} /> : null}
      <SelfUpdate />
      <Toast toast={toast} />
    </View>
  );
}


// Updates go out by themselves for every app when Settings says so, or for the apps set to Keep it
// updated: at launch and after each 15-minute check. Held apps and running jobs are left alone.
function autoUpdate(scan) {
  let queued = 0;
  for (const app of apps()) {
    if (app.hold || !scan?.apps?.[app.id]?.updatable || !(prefs.autoUpdate || autoUpdates(app.id))) continue;
    try { enqueue(app, 'update'); queued++; } catch (error) { note(`auto-update ${app.id}: ${error.message}`); }
  }
  if (queued) showToast(`Updating ${queued} ${queued === 1 ? 'app' : 'apps'}`);
}

function App() {
  const [phase, setPhase] = useState('splash');
  const done = useCallback(() => setPhase('main'), []);
  useEffect(() => {
    note(`Ghost Launcher ${VERSION} started`);
    loadCatalog();
    scanConsole();
    sweepTrash(ROOTS);
  }, []);
  return (
    <View className={hasStage() ? 'w-screen h-screen' : 'w-screen h-screen bg-ink'}>
      <AnimatePresence mode="wait">
        {phase === 'splash' ? <Splash key="splash" onDone={done} /> : <Shell key="main" />}
      </AnimatePresence>
    </View>
  );
}

AppRegistry.registerComponent('ghost-launcher', () => App);
