// src/components/boot-screen.tsx
// Branded loading screen shown during app startup (see app/_layout.tsx).
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { Wordmark } from './wordmark';

const LOG_LINES = [
  '> loading elements...',
  '> connecting to online services...',
  '> updating maps...',
];

export function BootScreen() {
  const [shown, setShown] = useState(1);

  useEffect(() => {
    const id = setInterval(
      () => setShown((n) => Math.min(n + 1, LOG_LINES.length)),
      600
    );
    return () => clearInterval(id);
  }, []);

  return (
    <View style={styles.root}>
      <View style={styles.center}>
        <Wordmark size={42} version />
        <Text style={styles.loading}>Loading...</Text>
        <View style={styles.logBox}>
          {LOG_LINES.slice(0, shown).map((line, i) => (
            <Text
              key={i}
              style={[styles.logLine, i === LOG_LINES.length - 1 && styles.logActive]}
            >
              {line}
            </Text>
          ))}
        </View>
      </View>
      <Text style={styles.credit}>Project by @papathought</Text>
    </View>
  );
}

const mono = Platform.select({ ios: 'Courier', default: 'monospace' });

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', width: '88%' },
  loading: { color: colors.text, fontSize: 30, marginTop: 28, marginBottom: 22 },
  logBox: {
    alignSelf: 'stretch', borderWidth: 1, borderColor: colors.accent,
    borderRadius: 8, paddingVertical: 12, paddingHorizontal: 14,
  },
  logLine: { color: colors.text, fontFamily: mono, fontSize: 13, marginVertical: 2 },
  logActive: { color: colors.accent },
  credit: {
    position: 'absolute', bottom: 40, color: colors.text,
    fontStyle: 'italic', fontSize: 15,
  },
});
