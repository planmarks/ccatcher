// src/components/level-up-modal.tsx
// In-app congratulations shown when the signed-in user gains a level.
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../AuthContext';
import { colors, fonts } from '../theme';

export function LevelUpModal() {
  const { justLeveledUp, clearLevelUp } = useAuth();
  const visible = justLeveledUp !== null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={clearLevelUp}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.emoji}>🎉</Text>
          <Text style={styles.title}>Level Up!</Text>
          <Text style={styles.level}>Level {justLeveledUp ?? ''}</Text>
          <Text style={styles.sub}>Keep spotting to reach the next one.</Text>
          <Pressable style={styles.btn} onPress={clearLevelUp}>
            <Text style={styles.btnText}>Nice!</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  card: {
    alignSelf: 'stretch',
    backgroundColor: colors.bg,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.accent,
    padding: 28,
    alignItems: 'center',
  },
  emoji: { fontSize: 44, marginBottom: 8 },
  title: { fontFamily: fonts.pixel, fontSize: 24, color: colors.text },
  level: { fontFamily: fonts.pixel, fontSize: 36, color: colors.accent, marginTop: 10 },
  sub: { color: colors.text, opacity: 0.8, marginTop: 12, textAlign: 'center' },
  btn: {
    marginTop: 22,
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 40,
  },
  btnText: { color: colors.onAccent, fontWeight: '800', fontSize: 16 },
});
