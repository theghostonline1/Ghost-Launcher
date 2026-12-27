// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// The deck: every project as a playing card on a wheel. The card in front stands raised in the middle;
// its neighbours sit along a circle whose centre is below the screen, each tucked under the one nearer
// the middle and darker the further out it is. The rest of the deck waits face down in a pile at each
// end. Left and right turn the wheel: the cards slide along the circle, one comes off a pile and turns
// face up, one goes face down onto the other pile. It goes round for ever. On arrival the cards are
// dealt from below the screen, the middle one first.
//
// The cards only ever move (translate). PS5 React draws a rotated or scaled view by rendering it off
// screen and resampling it, once per strip it crosses: a fan of tilted cards turned at 14 fps on the
// console, upright ones at about 50 (11-17 measurements). The one exception is a card turning over,
// one at a time.
//
// One element takes focus: a frame over the middle card (the focus light and the GPU halo sit on it),
// so the cards turn under a selector that stays put. Its left and right lead back to itself, and the
// moves turn the wheel.
import {memo, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {View, Text, Image, motion, useNavigationEvents} from '@ps5-react/core';
import markGhost from '../../assets/mark-ghost.png';
import {play, quiet, tick as tickSound, focus as focusSound, buzz} from '../../sounds.js';
import {iconOf} from '../data/catalog.js';
import {BRAND_PAIR, INK, alpha, mix, readable, washOf} from '../theme.js';
import {sectionName, sectionOf, sections} from '../data/catalog.js';
import {registerHalo} from './stage.jsx';
import {Badge, badgeOf} from './card.jsx';
import {COLOR, Icon, px} from './kit.jsx';

export const CARD_W = 184, CARD_H = 258;
const RADIUS_PX = 20;
export const CENTER_X = 640, CENTER_Y = 417;  // the middle card's centre at rest, logical px
export const LIFT = 18;                        // the middle card stands this much higher
const WHEEL = 800;                             // the circle's radius, logical px
const STEP = 11;                               // degrees between neighbours
const SPREAD = 4;                              // face-up cards each side, the outer ones running off the corners
const PILE_SHOWN = 2;                          // cards drawn in each pile (the rest aren't drawn at all)
const MOVE = {type: 'spring', stiffness: 250, damping: 27, mass: 0.9};
const DEAL_MS = 55;                            // between dealt cards
const rad = deg => (deg * Math.PI) / 180;
const mod = (n, m) => ((n % m) + m) % m;

/** Where a card sits `d` places from the middle (fractions are fine), as motion values. */
function slot(d) {
  const a = Math.abs(d), side = Math.sign(d);
  if (a <= SPREAD) {
    const angle = d * STEP;
    return {x: WHEEL * Math.sin(rad(angle)), y: WHEEL * (1 - Math.cos(rad(angle))) - (a < 1 ? LIFT * (1 - a) : 0),
      opacity: 1, face: true, dim: a === 0 ? 0 : 0.16 + 0.08 * (a - 1)};
  }
  const depth = a - SPREAD;  // 1 is the top of the pile
  const angle = side * ((SPREAD + 1) * STEP + (depth - 1) * 2.2);
  return {x: WHEEL * Math.sin(rad(angle)) + side * depth * 4, y: WHEEL * (1 - Math.cos(rad(angle))) + depth * 3,
    opacity: 1, face: false, dim: 0.42 + 0.08 * (depth - 1)};
}

// Below the screen, where the cards are dealt from.
const STACK = {x: 0, y: 460, opacity: 1};

// --- a card ----------------------------------------------------------------------------------------

const box = (left, top, width, height) => ({position: 'absolute', left: px(left), top: px(top), width: px(width), height: px(height)});

function CardBack() {
  const [a, b] = BRAND_PAIR;
  return (
    <View className="absolute inset-0 overflow-hidden" style={{borderRadius: px(RADIUS_PX),
      backgroundGradient: {type: 'linear', angle: 150, stops: [{color: mix(a, INK, 0.28)}, {color: mix(b, INK, 0.42)}, {color: mix(b, INK, 0.72)}]}}}>
      <View className="absolute" style={{...box(10, 10, CARD_W - 20, CARD_H - 20), borderRadius: px(RADIUS_PX - 7), borderWidth: px(2), borderColor: '#ffffff40'}} />
      <Image source={markGhost} style={box((CARD_W - 64) / 2, (CARD_H - 64) / 2, 64, 64)} />
    </View>
  );
}

/** What the card says along its bottom. */
function lineFor(app, status, job, soon) {
  if (soon) return {text: 'Coming soon', color: COLOR.muted};
  if (app.hold) return {text: app.hold, color: COLOR.muted};
  if (job) return {text: job.state === 'running' ? `${Math.round(job.progress * 100)}%` : 'In the queue', color: COLOR.gold};
  if (status?.updatable) return {text: 'Update ready', color: COLOR.gold};
  if (status?.installed) return {text: 'Installed', color: '#8fdab2'};
  return {text: sectionName(sectionOf(app)), color: COLOR.soft};
}

function CardFace({app, status, job, soon}) {
  const grey = Boolean(soon || app.hold);
  const [a, b] = grey ? ['#4a4858', '#22212c'] : washOf(app);
  const icon = iconOf(app);
  const badge = soon ? null : app.hold ? {label: '', tone: 'soft', icon: 'lock'} : badgeOf(app, status, job);
  const line = lineFor(app, status, job, soon);
  const suit = sections().find(s => s.id === sectionOf(app))?.icon || 'grid';
  return (
    <View className="absolute inset-0 overflow-hidden" style={{borderRadius: px(RADIUS_PX),
      backgroundGradient: {type: 'linear', angle: 160, stops: [{color: mix(a, INK, 0.08)}, {color: mix(b, INK, 0.5)}, {color: mix(b, INK, 0.8)}]}}}>
      {/* The suit pip shows the section. Nothing inside a card is transformed: the card itself is,
          and the engine renders a transformed subtree off screen, so a nested one costs it twice. */}
      <View className="absolute" style={{left: px(12), top: px(12)}}><Icon name={suit} size={16} color="#ffffffa0" /></View>
      <View className="absolute" style={{right: px(10), top: px(10)}}><Badge badge={badge} /></View>
      {icon ? <Image source={icon} style={{...box((CARD_W - 116) / 2, 46, 116, 116), borderRadius: px(27)}} /> : null}
      {icon && grey ? <View style={{...box((CARD_W - 116) / 2, 46, 116, 116), borderRadius: px(27), backgroundColor: '#2a2934c4'}} /> : null}
      <View className="absolute items-center gap-[4px]" style={{left: px(12), right: px(12), top: px(176)}}>
        <Text numberOfLines={2} className={grey ? 'font-heavy text-[17px] leading-[21px] text-soft text-center' : 'font-heavy text-[17px] leading-[21px] text-snow text-center'}>
          {app.short || app.name}
        </Text>
        <Text numberOfLines={1} className="font-semi text-[12px] text-center" style={{color: line.color}}>{line.text}</Text>
      </View>
      <View className="absolute inset-0" pointerEvents="none" style={{borderRadius: px(RADIUS_PX), borderWidth: px(1), borderColor: '#ffffff26'}} />
    </View>
  );
}

const FLIP_MS = 140;

const Card = memo(function Card({item, status, job, place, dealt, delay, entering}) {
  // Face down until it has landed (dealt cards) or while it waits in a pile.
  const [landed, setLanded] = useState(dealt && !entering);
  useEffect(() => {
    if (landed) return undefined;
    const id = setTimeout(() => setLanded(true), dealt ? 120 : delay + 260);
    return () => clearTimeout(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const face = place.face && landed;
  // The turn-over (scaleX) is a transform inside the card's own, so it exists only while it plays.
  const [flipping, setFlipping] = useState(false);
  const shown = useRef(face);
  useEffect(() => {
    if (shown.current === face) return undefined;
    shown.current = face;
    setFlipping(true);
    const id = setTimeout(() => setFlipping(false), FLIP_MS + 40);
    return () => clearTimeout(id);
  }, [face]);
  const content = (
    <>
      {face ? <CardFace app={item.app} status={status} job={job} soon={item.soon} /> : <CardBack />}
      {place.dim > 0 ? (
        <View className="absolute inset-0" pointerEvents="none" style={{borderRadius: px(RADIUS_PX), backgroundColor: alpha('#05040a', place.dim)}} />
      ) : null}
    </>
  );
  const target = {x: place.x, y: place.y};
  const from = entering ? slot(entering) : STACK;
  return (
    <motion.View className="absolute" style={box(CENTER_X - CARD_W / 2, CENTER_Y - CARD_H / 2, CARD_W, CARD_H)}
      initial={dealt && !entering ? false : {x: from.x, y: from.y}}
      animate={target} transition={dealt ? MOVE : {...MOVE, delay: delay / 1000}}>
      {flipping ? (
        <motion.View key={face ? 'face' : 'back'} className="absolute inset-0" initial={{scaleX: 0.05}} animate={{scaleX: 1}}
          transition={{type: 'tween', duration: FLIP_MS / 1000, ease: 'easeOut'}}>{content}</motion.View>
      ) : <View className="absolute inset-0">{content}</View>}
    </motion.View>
  );
});

// --- the wheel -------------------------------------------------------------------------------------

/**
 * items: [{key, app, soon?}]. statusOf(app) and jobOf(app) give each card's state. The middle card is
 * reported through onCenter (after it settles for a moment) and opened by Cross (onPress).
 */
export function Deck({items, focusKey, startKey, autoFocus, statusOf, jobOf, onCenter, onPress, onFocusChange, color}) {
  const n = items.length;
  const ids = items.map(item => item.key).join('|');
  const startIndex = Math.max(0, items.findIndex(item => item.key === startKey));
  const [rot, setRot] = useState(startIndex);
  const [dealt, setDealt] = useState(false);
  const focusedRef = useRef(false);
  const centerKey = n ? items[mod(rot, n)].key : null;
  const lastCenter = useRef(centerKey);
  const lastIds = useRef(ids);

  // The list changed (a refresh, a scan): keep the same card in the middle.
  useEffect(() => {
    if (lastIds.current === ids) return;
    lastIds.current = ids;
    const keep = items.findIndex(item => item.key === lastCenter.current);
    setRot(keep >= 0 ? keep : 0);
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps

  // The deal: a short run of rising ticks, then the cards move as one wheel.
  useEffect(() => {
    if (!n) return undefined;
    const ranks = Math.min(n, 2 * SPREAD + 1);
    for (let i = 0; i < Math.min(ranks, 5); i++) setTimeout(() => play(tickSound, {volume: 0.45, pitch: 0.9 + i * 0.07, pan: (i % 2 ? 0.25 : -0.25)}), 80 + i * DEAL_MS * 1.4);
    const id = setTimeout(() => setDealt(true), 120 + ranks * DEAL_MS + 450);
    return () => clearTimeout(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const center = n ? items[mod(rot, n)] : null;
  useEffect(() => {
    lastCenter.current = centerKey;
    if (!center) return undefined;
    const id = setTimeout(() => onCenter?.(center), 90);
    return () => clearTimeout(id);
  }, [centerKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const turn = useCallback(by => {
    if (n < 2) return;
    setRot(r => r + by);
    play(focusSound, {pan: by > 0 ? 0.3 : -0.3, pitch: 1 + (Math.random() - 0.5) * 0.04});
    buzz(0.16, 12);
  }, [n]);

  useNavigationEvents(event => {
    if (!focusedRef.current || event.type !== 'move') return;
    if (event.direction === 'left') turn(-1);
    else if (event.direction === 'right') turn(1);
  });

  const haloColor = color || (center ? (center.soon || center.app.hold ? '#9b97b8' : readable(washOf(center.app)[0])) : '#8466ff');
  useEffect(() => registerHalo(focusKey, haloColor, RADIUS_PX), [focusKey, haloColor]);

  // Each card's place: its unwrapped position nearest the middle. A card whose lap changed has just
  // come round from the other end, so it gets a new element that slides in from its pile.
  const cards = useMemo(() => {
    const out = [];
    items.forEach((item, i) => {
      const lap = Math.round((rot - i) / n);
      const d = i + lap * n - rot;
      out.push({item, d, key: `${item.key}:${lap}`});
    });
    out.sort((x, y) => Math.abs(y.d) - Math.abs(x.d) || x.d - y.d);
    return out;
  }, [items, rot, n]);

  const seenKeys = useRef(null);
  const firstKeys = seenKeys.current === null;
  const currentKeys = new Set(cards.map(c => c.key));
  const entering = new Map();
  if (!firstKeys) for (const c of cards) if (!seenKeys.current.has(c.key)) entering.set(c.key, c.d + Math.sign(c.d || 1));
  useEffect(() => { seenKeys.current = currentKeys; });

  const rank = d => (Math.abs(d) * 2 - (d < 0 ? 1 : 0));
  return (
    <>
      {cards.filter(({d}) => Math.abs(d) <= SPREAD + PILE_SHOWN).map(({item, d, key}) => (
        <Card key={key} item={item} place={slot(d)} status={statusOf(item.app)} job={jobOf(item.app)}
          dealt={dealt} entering={entering.get(key) || 0} delay={120 + Math.max(0, rank(d)) * DEAL_MS} />
      ))}
      <View focusKey={focusKey} autoFocus={autoFocus} nextFocusLeft={focusKey} nextFocusRight={focusKey}
        onPress={() => center && onPress?.(center)}
        onFocus={() => { focusedRef.current = true; quiet.move = true; onFocusChange?.(true); }}
        onBlur={() => { focusedRef.current = false; quiet.move = false; onFocusChange?.(false); }}
        style={{...box(CENTER_X - CARD_W / 2, CENTER_Y - LIFT - CARD_H / 2, CARD_W, CARD_H), borderRadius: px(RADIUS_PX)}}>
        {/* No running light here: it would redraw the turned cards under it every frame (the GPU halo and
            sweep mark the middle card instead). Hidden: the middle card's key, for tests/deck_to.py. */}
        <Text className="hidden">{center ? center.key : ''}</Text>
      </View>
    </>
  );
}
