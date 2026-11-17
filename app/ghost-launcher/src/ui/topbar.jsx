// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// The top of every main screen (Ghost VR's): the mark and the wordmark, the tabs with their icons in
// a glass bar, the open tab ringed by a slowly turning band, then the downloads ring and the clock.
// The mark's plate, the wordmark's "Launcher" and the ring take shades of the focused project's colours
// and fade smoothly to the next one's. Focusing a tab opens it, Cross or Down enters it; L1/R1 switch
// tabs from anywhere. The downloads ring fills with the running job and opens the queue.
import {memo, useCallback, useEffect, useMemo, useState, useSyncExternalStore} from 'react';
import {View, Text, Image, FocusScope, Animated, Easing, useAnimatedValue, motion, transitions} from '@ps5-react/core';
import {SMALL_MARK, WORD_PARTS} from '../../art.js';
import markGhost from '../../assets/mark-ghost.png';
import wordGhost from '../../assets/word-ghost.png';
import wordLauncher from '../../assets/word-launcher.png';
import wordLauncherFade from '../../assets/word-launcher-fade.png';
import {ColorFade} from './fade.jsx';
import {COLOR, Icon, ProgressRing, px} from './kit.jsx';
import {focusKey} from './focus.jsx';
import {ambient} from './stage.jsx';
import {paletteFor} from '../theme.js';
import {TABS} from './nav.jsx';
import {getJobs, subscribeJobs} from '../data/jobs.js';
import {consoleState, subscribeConsole} from '../data/console.js';
import {appEvents} from '../app/events.js';

const LABELS = {discover: 'Discover', apps: 'Apps', vr: 'PS VR2', online: 'Online', library: 'Library', settings: 'Settings'};
const ICONS = {discover: 'sparkle', apps: 'grid', vr: 'vr2', online: 'globe', library: 'library', settings: 'settings'};
const TAB_W = 112, GAP = 4;
const STEP = TAB_W + GAP;
const ring = colors => ({type: 'conic', width: 3, stops: colors.map((color, i) => ({color, offset: i / (colors.length - 1)}))});
const FADE_RADIUS = {borderRadius: Math.round(SMALL_MARK * 15 / 64)};

function usePalette() {
  const {app} = useSyncExternalStore(ambient.subscribe, ambient.get);
  return useMemo(() => paletteFor(app), [app]);
}

function Brand() {
  const palette = usePalette();
  const {ghost, launcher: store, launcherLeft: storeLeft} = WORD_PARTS;
  return (
    <View className="flex-row items-center gap-[12px]">
      <View style={{width: SMALL_MARK, height: SMALL_MARK}}>
        <ColorFade value={palette} render={p => (
          <View className="absolute inset-0" style={{...FADE_RADIUS, backgroundGradient: {type: 'linear', angle: 135,
            stops: [{color: p[1]}, {color: p[0]}, {color: p[4]}]}}} />
        )} />
        <Image source={markGhost} style={{position: 'absolute', left: 0, top: 0, width: SMALL_MARK, height: SMALL_MARK}} />
        <View className="absolute inset-0" style={{...FADE_RADIUS, backgroundGradient: {type: 'linear', angle: 180,
          stops: [{color: '#ffffff55', offset: 0}, {color: '#ffffff12', offset: 0.5}, {color: '#ffffff00', offset: 1}]}}} />
      </View>
      <View style={{width: storeLeft + store[0], height: ghost[1]}}>
        <Image source={wordGhost} style={{position: 'absolute', left: 0, top: 0, width: ghost[0], height: ghost[1], tintColor: '#f4f2fa'}} />
        <ColorFade value={palette} style={{position: 'absolute', left: storeLeft, top: 0, width: store[0], height: store[1]}} render={p => (
          <>
            <Image source={wordLauncher} style={{position: 'absolute', left: 0, top: 0, width: store[0], height: store[1], tintColor: p[1]}} />
            <Image source={wordLauncherFade} style={{position: 'absolute', left: 0, top: 0, width: store[0], height: store[1], tintColor: p[0]}} />
          </>
        )} />
      </View>
    </View>
  );
}

function clockText() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function Clock() {
  const [now, setNow] = useState(clockText);
  useEffect(() => {
    const id = setInterval(() => setNow(clockText()), 15000);
    return () => clearInterval(id);
  }, []);
  return <Text className="font-semi text-[18px] text-snow">{now}</Text>;
}

function Pill({focused}) {
  const palette = usePalette();
  const angle = useAnimatedValue(0);
  useEffect(() => {
    const run = Animated.loop(Animated.timing(angle, {toValue: 360, duration: 9000, easing: Easing.linear}));
    run.start();
    return () => run.stop();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View className="absolute inset-0">
      <View className="absolute inset-0" style={{borderRadius: px(21), backgroundColor: focused ? '#2b2650' : '#1f1c3a'}} />
      <ColorFade value={palette} render={p => (
        <Animated.View pointerEvents="none" style={{position: 'absolute', left: 0, top: 0, right: 0, bottom: 0,
          borderRadius: px(21), borderGradient: ring(p), borderGradientAngle: angle}} />
      )} />
    </View>
  );
}

const Tab = memo(function Tab({name, open, onFocus, onBlur, badge}) {
  return (
    <View focusKey={`tab:${name}`} onFocus={() => onFocus(name)} onBlur={() => onBlur(name)}
      onPress={() => focusKey(`screen-${name}`)} nextFocusDown={`screen-${name}`}
      className="h-[42px] flex-row items-center justify-center gap-[8px]" style={{width: px(TAB_W)}}>
      <Icon name={ICONS[name]} size={18} color={open ? COLOR.white : COLOR.muted} />
      <Text className={open ? 'font-semi text-[15px] text-white' : 'font-semi text-[15px] text-muted'}>{LABELS[name]}</Text>
      {badge ? (
        <View className="min-w-[20px] h-[20px] px-[5px] rounded-full bg-gold items-center justify-center">
          <Text className="font-heavy text-[12px] text-ink">{String(badge)}</Text>
        </View>
      ) : null}
    </View>
  );
});

/** The running job's ring, or the count of waiting ones; opens the download queue. */
function Downloads() {
  const jobs = useSyncExternalStore(subscribeJobs, getJobs);
  const running = jobs.find(j => j.state === 'running');
  const waiting = jobs.filter(j => j.state === 'queued').length;
  const [focused, setFocused] = useState(false);
  if (!running && !waiting) return null;
  return (
    <View focusKey="tab:downloads" onPress={() => appEvents.emit('panel', 'downloads')}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      className="flex-row items-center gap-[8px] h-[46px] pl-[6px] pr-[12px] rounded-full bg-ink/60 border-2 border-white/10 focused:border-snow">
      <ProgressRing fraction={running ? running.progress : 0} color="#ffcb45" size={34}>
        <Icon name="download" size={14} color={COLOR.snow} />
      </ProgressRing>
      <Text className="font-semi text-[14px] text-snow">
        {running ? `${Math.round(running.progress * 100)}%` : String(waiting)}
      </Text>
    </View>
  );
}

export const TopBar = memo(function TopBar({tab, onSelect}) {
  const [focused, setFocused] = useState(null);
  const scan = useSyncExternalStore(subscribeConsole, consoleState);
  const updates = Object.values(scan.apps).filter(s => s.updatable).length;
  const enter = useCallback(key => { setFocused(key); onSelect(key); }, [onSelect]);
  const leave = useCallback(key => {
    setTimeout(() => setFocused(current => (current === key ? null : current)), 0);
  }, []);
  const index = Math.max(0, TABS.indexOf(tab));
  return (
    <>
      <View className="absolute left-0 right-0 top-0 h-[120px] bg-gradient-to-b from-ink/80 via-ink/35 to-transparent" pointerEvents="none" />
      <View className="absolute left-[64px] right-[64px] top-[24px] h-[54px] flex-row items-center gap-[12px]">
        <Brand />
        <View className="w-[22px]" />
        <FocusScope focusKey="tabs" wrap>
          <View className="relative flex-row p-[5px] rounded-full bg-ink/55 border border-white/10" style={{gap: px(GAP)}}>
            <motion.View className="absolute top-[5px] left-[5px] h-[42px]" style={{width: px(TAB_W)}}
              initial={false} animate={{x: index * STEP}} transition={transitions.focus}>
              <Pill focused={Boolean(focused)} />
            </motion.View>
            {TABS.map(key => (
              <Tab key={key} name={key} open={key === tab} onFocus={enter} onBlur={leave}
                badge={key === 'library' ? updates : 0} />
            ))}
          </View>
        </FocusScope>
        <View className="flex-1" />
        <Downloads />
        <Clock />
      </View>
    </>
  );
});
