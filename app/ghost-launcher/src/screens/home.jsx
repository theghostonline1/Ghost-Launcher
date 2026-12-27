// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Discover: the deck (src/ui/deck.jsx) with the card in the middle named above it and lighting the whole
// launcher, and its main action just under it: updates first, then the featured projects, then the
// newest, at most DECK_MAX cards (Browse holds everything). It remembers the card it was on.
import {memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {View, Text, Image, FocusScope} from '@ps5-react/core';
import {Deck, CARD_H, CENTER_Y, LIFT} from '../ui/deck.jsx';
import {COLOR, Icon, px, size} from '../ui/kit.jsx';
import {lightFor, setMood} from '../ui/stage.jsx';
import {useNav} from '../ui/nav.jsx';
import {focusKey} from '../ui/focus.jsx';
import {Hints} from '../../ui.jsx';
import {BUTTON} from '../../art.js';
import btnSquare from '../../assets/btn-square.png';
import {apps, appById, catalogState, comingSoon, latestOf, sizeOf, subscribeCatalog} from '../data/catalog.js';
import {consoleState, subscribeConsole} from '../data/console.js';
import {getJobs, subscribeJobs} from '../data/jobs.js';
import {ago, showTag} from '../data/versions.js';
import {readable, washOf} from '../theme.js';
import {appEvents} from '../app/events.js';
import {actionFor, runAction} from './actions.js';

const remembered = new Map();   // tab -> the card key it was on
const DECK_MAX = 24;            // a wheel stays readable (and cheap to turn) up to about this many

const newest = (x, y) => Date.parse(latestOf(y)?.date || 0) - Date.parse(latestOf(x)?.date || 0);

function deckFor(tab, scan, featured) {
  const all = apps();
  const held = a => Boolean(a.hold);
  let list;
  if (tab === 'discover') {
    const order = new Map(featured.map((id, i) => [id, i]));
    const rank = a => (held(a) ? 3 : scan.apps[a.id]?.updatable ? 0 : order.has(a.id) ? 1 : 2);
    list = [...all].sort((x, y) => rank(x) - rank(y) || (order.get(x.id) ?? 0) - (order.get(y.id) ?? 0) || newest(x, y)).slice(0, DECK_MAX);
  } else {
    list = all.filter(a => a.lane === tab).sort((x, y) => Number(held(x)) - Number(held(y)) || newest(x, y));
  }
  const soon = comingSoon().filter(s => tab === 'discover' || s.lane === tab);
  const ranked = [...list.map(app => ({key: app.id, app})), ...soon.map(app => ({key: `soon:${app.id}`, app, soon: true}))];
  // On a wheel the best cards go either side of the first one (right, left, right...), so whatever is
  // greyed out ends up round the back.
  const wheel = new Array(ranked.length);
  ranked.forEach((item, i) => { wheel[i % 2 ? (i + 1) / 2 : (ranked.length - i / 2) % ranked.length] = item; });
  return wheel;
}

const downloads = app => (app.releases || []).reduce((n, r) => n + (r.downloads || 0), 0);
const count = n => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

/** The middle card's project, named above the deck. */
const Info = memo(function Info({item}) {
  if (!item) return null;
  const {app, soon} = item;
  const latest = soon ? null : latestOf(app);
  const facts = soon ? ['Coming soon'] : [latest ? showTag(latest.tag) : null, latest ? size(sizeOf(latest)) : null,
    latest ? `Updated ${ago(latest.date)}` : null, downloads(app) ? `${count(downloads(app))} downloads` : null].filter(Boolean);
  return (
    // No fade: an animated block this wide is composited off screen on every frame of a turn.
    <View className="absolute items-center gap-[8px]" style={{left: px(140), right: px(140), top: px(104)}}>
      <Text numberOfLines={1} className="font-display text-[44px] leading-[52px] text-snow tracking-[-0.5px] text-center">{app.name}</Text>
      <Text numberOfLines={1} className="font-mid text-[16px] text-soft text-center">{facts.join('  ·  ')}</Text>
      {app.tagline ? <Text numberOfLines={2} className="font-inter text-[17px] leading-[24px] text-snow/85 text-center" style={{width: px(820)}}>{app.tagline}</Text> : null}
    </View>
  );
});

/** The middle card's main action, under it: Square does it. */
const Action = memo(function Action({item, status, job}) {
  if (!item) return null;
  const top = CENTER_Y - LIFT + CARD_H / 2 + 20;
  if (item.soon) return null;
  const {app} = item;
  const action = actionFor(app, status, job);
  const tint = readable(washOf(app)[0]);
  const live = !action.disabled;
  const label = action.kind === 'queue' && job?.state === 'running' ? `${Math.round(job.progress * 100)}%` : action.label;
  return (
    <View className="absolute left-0 right-0 items-center" style={{top: px(top)}}>
      <View className="flex-row items-center gap-[10px] h-[40px] pl-[8px] pr-[18px] rounded-full border"
        style={{backgroundColor: live ? '#0d0c16b0' : '#0d0c1680', borderColor: live ? `${tint}99` : '#ffffff22'}}>
        {live ? <Image source={btnSquare} style={{width: BUTTON, height: BUTTON}} />
          : <View className="w-[22px] items-center"><Icon name={action.icon || 'lock'} size={16} color={COLOR.muted} /></View>}
        <Text className="font-semi text-[16px]" style={{color: live ? COLOR.snow : COLOR.muted}}>{label}</Text>
      </View>
    </View>
  );
});

export function HomeScreen({tab, hide, covered, active}) {
  const nav = useNav();
  const info = useSyncExternalStore(subscribeCatalog, catalogState);
  const scan = useSyncExternalStore(subscribeConsole, consoleState);
  const jobs = useSyncExternalStore(subscribeJobs, getJobs);
  const featured = info.catalog?.featured || [];
  // The deck's order is set when the tab opens (and when the catalog changes), not on every scan, so a
  // finished install doesn't reshuffle the cards under the player.
  const scanned = scan.scanned;
  const items = useMemo(() => deckFor(tab, scan, featured), [tab, info.catalog, scanned]); // eslint-disable-line react-hooks/exhaustive-deps
  const [center, setCenter] = useState(() => items.find(i => i.key === remembered.get(tab)) || items[0] || null);
  const centerRef = useRef(center);
  centerRef.current = center;
  const jobOf = useCallback(app => jobs.find(j => j.appId === app.id && (j.state === 'queued' || j.state === 'running')) || null, [jobs]);
  const statusOf = useCallback(app => scan.apps[app.id] || null, [scan]);

  // Discover stays mounted under the other tabs, so its autoFocus only runs once. Coming back to it
  // goes straight into the deck, as every other tab does when it opens (it used to stay on the tab bar).
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) focusKey(`screen-${tab}`);
    wasActive.current = active;
  }, [active, tab]);
  useEffect(() => { if (!hide) { setMood(tab === 'discover' ? 'hero' : 'browse'); if (centerRef.current) lightFor(centerRef.current.soon ? null : centerRef.current.app); } }, [hide, tab]);
  const onCenter = useCallback(item => {
    remembered.set(tab, item.key);
    setCenter(item);
    if (!hide) lightFor(item.soon ? null : item.app, tab === 'discover' ? 'hero' : 'browse');
  }, [tab, hide]);
  const open = useCallback(item => { if (!item.soon) nav.push('app', {id: item.app.id}); }, [nav]);
  const onAction = useCallback(action => {
    const item = centerRef.current;
    if (action === 'square' && item && !item.soon) {
      const fresh = appById(item.app.id) || item.app;
      const act = actionFor(fresh, scan.apps[fresh.id], jobOf(fresh));
      if (act.kind === 'replace') nav.push('app', {id: fresh.id, ask: 'replace'});
      else if (!act.disabled) runAction(fresh, act);
      return true;
    }
    if (action === 'triangle') { appEvents.emit('panel', 'downloads'); return true; }
    return false;
  }, [scan, jobOf, nav]);

  const current = center && items.find(i => i.key === center.key) ? center : items[0] || null;
  const status = current && !current.soon ? scan.apps[current.app.id] : null;
  const job = current && !current.soon ? jobOf(current.app) : null;
  const action = current && !current.soon ? actionFor(current.app, status, job) : null;
  return (
    <FocusScope autoFocus restoreFocus focusKey={`screen-${tab}`} inert={covered} onAction={onAction}
      onBack={() => { focusKey(`tab:${tab}`); return true; }}>
      <View className={hide ? 'hidden' : 'absolute inset-0'}>
        <Info item={current} />
        {items.length ? (
          <Deck items={items} focusKey={`deck:${tab}`} startKey={remembered.get(tab)} autoFocus
            statusOf={statusOf} jobOf={jobOf} onCenter={onCenter} onPress={open} />
        ) : null}
        <Action item={current} status={status} job={job} />
        <View className="absolute left-0 right-0 bottom-[16px] items-center" pointerEvents="none">
          <Hints items={[['cross', 'Details'], action && !action.disabled ? ['square', action.label] : null,
            ['triangle', 'Downloads'], ['shoulders', 'Sections']]} />
        </View>
      </View>
    </FocusScope>
  );
}
