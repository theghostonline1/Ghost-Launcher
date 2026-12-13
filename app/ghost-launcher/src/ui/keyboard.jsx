// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 theghostonline
// A controller keyboard for search (the engine has no system keyboard): letters and digits in a grid,
// then Space and Delete. Square deletes from anywhere on it, Triangle adds a space.
import {memo, useCallback} from 'react';
import {View, Text, FocusScope} from '@ps5-react/core';
import {COLOR, Icon, px} from './kit.jsx';

const ROWS = ['abcdefg', 'hijklmn', 'opqrstu', 'vwxyz-.', '1234567', '890'];
const KEY = 54;

const Key = memo(function Key({label, icon, wide, onPress, first}) {
  return (
    <View focusKey={`kb:${label}`} autoFocus={first} onPress={onPress}
      className="items-center justify-center rounded-[12px] bg-white/10 border-2 border-transparent focused:border-snow focused:bg-white/20"
      style={{width: px(wide ? KEY * 2 + 6 : KEY), height: px(KEY)}}>
      {icon ? <Icon name={icon} size={20} color={COLOR.snow} />
        : <Text className="font-semi text-[20px] text-snow">{label.toUpperCase()}</Text>}
    </View>
  );
});

export function Keyboard({value, onChange, focusKey: scopeKey = 'keyboard', autoFocus}) {
  const type = useCallback(ch => onChange(value + ch), [value, onChange]);
  const erase = useCallback(() => onChange(value.slice(0, -1)), [value, onChange]);
  const onAction = useCallback(action => {
    if (action === 'square') { erase(); return true; }
    if (action === 'triangle') { type(' '); return true; }
    return false;
  }, [erase, type]);
  return (
    <FocusScope focusKey={scopeKey} onAction={onAction}>
      <View className="gap-[6px]">
        {ROWS.map((row, r) => (
          <View key={row} className="flex-row gap-[6px]">
            {[...row].map((ch, c) => <Key key={ch} label={ch} onPress={() => type(ch)} first={autoFocus && r === 0 && c === 0} />)}
            {r === ROWS.length - 1 ? (
              <>
                <Key label="space" icon="space" wide onPress={() => type(' ')} />
                <Key label="delete" icon="backspace" wide onPress={erase} />
              </>
            ) : null}
          </View>
        ))}
      </View>
    </FocusScope>
  );
}
