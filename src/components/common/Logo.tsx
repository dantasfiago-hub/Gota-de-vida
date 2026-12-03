import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '@/theme';

export function Logo({ light, size = 40 }: { light?: boolean; size?: number }) {
  const markColor = light ? colors.white : colors.primary;
  const heartColor = light ? colors.primary : colors.white;

  return (
    <View style={styles.row} accessible accessibilityLabel="Gota de Vida">
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path
          d="M50 4C43 16 19 42 19 61C19 80 33 94 50 94C67 94 81 80 81 61C81 42 57 16 50 4Z"
          fill={markColor}
        />
        <Path
          d="M50 78C45 72 31 62 31 51C31 42 38 37 45 41C48 43 49 46 50 48C51 46 52 43 55 41C62 37 69 42 69 51C69 62 55 72 50 78Z"
          fill={heartColor}
        />
      </Svg>
      <Text style={[styles.text, { color: light ? colors.white : colors.primaryDark, fontSize: size * 0.7 }]}>Gota de Vida</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { fontWeight: '800' },
});
