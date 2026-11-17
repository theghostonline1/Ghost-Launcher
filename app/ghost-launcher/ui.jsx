// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// Ghost Launcher's shared pieces, from Ghost VR and Ghost Play: the mark and wordmark, controller hints,
// the focus light and the page motion. The screens' other building blocks are in src/ui/kit.jsx.
import {useEffect} from 'react';
import {View, Text, Image, Animated, Easing, useAnimatedValue, transitions} from '@ps5-react/core';
import markSmall from './assets/mark-small.png';
import btnCross from './assets/btn-cross.png';
import btnCircle from './assets/btn-circle.png';
import btnTriangle from './assets/btn-triangle.png';
import btnSquare from './assets/btn-square.png';
import {BUTTON, SMALL_MARK} from './art.js';

export const rise = {
  hidden: {opacity: 0, y: 12},
  shown: {opacity: 1, y: 0, transition: transitions.panel},
  gone: {opacity: 0, transition: transitions.exit},
};

export function Mark() {
  return <Image source={markSmall} style={{width: SMALL_MARK, height: SMALL_MARK}} />;
}

export function Wordmark({big}) {
  return big
    ? <Text className="font-heavy text-[44px] text-snow tracking-[-0.5px]">Ghost Launcher</Text>
    : <Text className="font-heavy text-[20px] text-snow">Ghost Launcher</Text>;
}

const key = 'h-[22px] px-[6px] rounded-md border-2 border-soft justify-center';
const word = text => <View className={key}><Text className="font-semi text-[11px] text-soft">{text}</Text></View>;
const pair = (a, b) => <View className="flex-row gap-1">{word(a)}{word(b)}</View>;
const GLYPHS = {
  cross: <Image source={btnCross} style={{width: BUTTON, height: BUTTON}} />,
  circle: <Image source={btnCircle} style={{width: BUTTON, height: BUTTON}} />,
  triangle: <Image source={btnTriangle} style={{width: BUTTON, height: BUTTON}} />,
  square: <Image source={btnSquare} style={{width: BUTTON, height: BUTTON}} />,
  shoulders: pair('L1', 'R1'),
  triggers: pair('L2', 'R2'),
  r3: word('R3'),
  options: word('OPTIONS'),
  touchpad: word('TOUCHPAD'),
};

/** items: [glyph, label] pairs; glyph is cross, circle, triangle, square, shoulders, triggers, r3, options or touchpad. */
export function Hints({items}) {
  return (
    <View className="flex-row items-center gap-7">
      {items.filter(Boolean).map(([name, label]) => (
        <View key={name} className="flex-row items-center gap-2">
          {GLYPHS[name]}
          <Text className="font-inter text-[14px] text-soft">{label}</Text>
        </View>
      ))}
    </View>
  );
}

// The PS5-style light running around a focused element's border. Mount it only on the focused
// element, so one light runs at a time; radius is in render px.
export function FocusLight({color, radius, width = 4}) {
  const phase = useAnimatedValue(0);
  useEffect(() => {
    const run = Animated.loop(Animated.timing(phase, {toValue: 1, duration: 2400, easing: Easing.linear}));
    run.start();
    return () => run.stop();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View pointerEvents="none" style={{position: 'absolute', left: 0, top: 0, right: 0, bottom: 0,
      borderRadius: radius, borderSweepColor: color, borderSweepWidth: width, borderSweepLength: 0.35,
      borderSweepPhase: phase}} />
  );
}
