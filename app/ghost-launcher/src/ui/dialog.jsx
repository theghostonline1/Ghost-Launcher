// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// A dialog over the page. On the GPU stage the page behind turns to frosted glass (a blurred copy of
// the last frame) and stops drawing while the dialog is up; the page hides itself with `frosted`.
// Without the stage it's the usual dark veil.
import {useEffect} from 'react';
import {View, Text, FocusScope, motion} from '@ps5-react/core';
import {frost, hasStage} from './stage.jsx';
import {play, modal, close} from '../../sounds.js';
import {px} from './kit.jsx';

export function Dialog({focusKey, title, color = '#8466ff', onClose, width = 620, children}) {
  useEffect(() => {
    frost(true);
    play(modal);
    return () => { frost(false); play(close); };
  }, []);
  return (
    <View className={hasStage() ? 'absolute inset-0 items-center justify-center bg-ink/25' : 'absolute inset-0 items-center justify-center bg-ink/80'}>
      <FocusScope autoFocus trap focusKey={focusKey} onBack={() => { onClose(); return true; }}>
        <motion.View className="gap-[16px] p-[30px] rounded-[26px] bg-panel/85 border border-white/15" style={{width: px(width)}}
          initial={{opacity: 0, y: 18}} animate={{opacity: 1, y: 0}} transition={{type: 'spring', stiffness: 260, damping: 26}}>
          <View className="flex-row items-center gap-[10px]">
            <View className="w-[4px] h-[22px] rounded-full" style={{backgroundColor: color}} />
            <Text className="font-heavy text-[22px] text-snow">{title}</Text>
          </View>
          {children}
        </motion.View>
      </FocusScope>
    </View>
  );
}

/** Whether the page under a dialog should stop drawing (the frost shows it instead). */
export const frostedPage = open => open && hasStage();
