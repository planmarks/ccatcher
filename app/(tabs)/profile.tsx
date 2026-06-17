// app/(tabs)/profile.tsx
import { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  Alert,
} from 'react-native';
import { useAuth } from '../../src/AuthContext';
import {
  updateUsername,
  setVisibility,
  deleteAllEntries,
  getTeam,
  getUserGlobalRank,
  getTeamGlobalRank,
  Visibility,
} from '../../src/firestore';
import { colors, fonts } from '../../src/theme';
import { levelInfo } from '../../src/leveling';

export default function Profile() {
  const { user, profile, signOut, changePassword, deleteAccount } = useAuth();
  const [newName, setNewName] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');

  const [rank, setRank] = useState<number | null>(null);
  const [teamName, setTeamName] = useState<string | null>(null);
  const [teamRank, setTeamRank] = useState<number | null>(null);

  // Recompute ranks whenever score/team changes.
  useEffect(() => {
    if (!profile) return;
    let alive = true;
    getUserGlobalRank(profile.score).then((r) => alive && setRank(r));
    if (profile.teamId) {
      getTeam(profile.teamId).then((t) => {
        if (!alive || !t) return;
        setTeamName(t.name);
        getTeamGlobalRank(t.score).then((r) => alive && setTeamRank(r));
      });
    } else {
      setTeamName(null);
      setTeamRank(null);
    }
    return () => {
      alive = false;
    };
  }, [profile?.score, profile?.teamId]);

  if (!user || !profile) return null;

  const lvl = levelInfo(profile.score);

  const handleRename = async () => {
    if (!newName.trim()) return;
    try {
      await updateUsername(user.uid, newName.trim());
      setNewName('');
      Alert.alert('Done', 'Username updated.');
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const toggleVisibility = async () => {
    const next: Visibility = profile.visibility === 'public' ? 'private' : 'public';
    await setVisibility(user.uid, next).catch((e) => Alert.alert('Error', e.message));
  };

  const handlePassword = async () => {
    if (!newPw) return;
    if (newPw !== confirmPw) return Alert.alert('Check passwords', 'They do not match.');
    try {
      await changePassword(newPw);
      setNewPw('');
      setConfirmPw('');
      Alert.alert('Done', 'Password changed.');
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const confirmDanger = (msg: string, action: () => Promise<void>) =>
    Alert.alert('Are you sure?', msg, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => action().catch((e) => Alert.alert('Error', e.message)),
      },
    ]);

  const handleDeleteAccount = () =>
    Alert.prompt?.(
      'Confirm password',
      'Enter your current password to delete your account.',
      (pw) => deleteAccount(pw).catch((e) => Alert.alert('Error', e.message)),
      'secure-text'
    ) ??
    Alert.alert('Delete account', 'Re-enter your password to confirm deletion.');

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 20 }}>
      <Text style={styles.title}>Profile</Text>
      <Text style={styles.xp}>{profile.score}XP</Text>
      <Text style={styles.username}>{profile.username}</Text>

      {/* Level + progress to the next level */}
      <View style={styles.levelRow}>
        <Text style={styles.levelText}>Level {lvl.level}</Text>
        <Text style={styles.levelHint}>
          {lvl.intoLevel}/{lvl.span} XP to Level {lvl.level + 1}
        </Text>
      </View>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${Math.round(lvl.progress * 100)}%` }]} />
      </View>

      <View style={styles.kvBlock}>
        <KV label="Global Rank" value={rank ? `#${rank}` : '—'} />
        {profile.teamId && (
          <>
            <KV label="Team" value={teamName ?? '—'} />
            <KV label="Team Rank" value={teamRank ? `#${teamRank}` : '—'} />
          </>
        )}
      </View>

      <Text style={styles.section}>Profile Settings</Text>
      <Text style={styles.label}>Change Username</Text>
      <View style={styles.row}>
        <TextInput
          style={styles.input}
          placeholder="New Username"
          placeholderTextColor={colors.placeholder}
          autoCapitalize="none"
          value={newName}
          onChangeText={setNewName}
        />
        <Pressable style={styles.btn} onPress={handleRename}>
          <Text style={styles.btnText}>Change</Text>
        </Pressable>
      </View>

      <Text style={styles.label}>Visibility</Text>
      <Pressable style={styles.toggle} onPress={toggleVisibility}>
        <Text style={styles.toggleText}>
          {profile.visibility === 'public' ? 'Public' : 'Private'} — tap to switch
        </Text>
      </Pressable>

      <Text style={styles.section}>Privacy Settings</Text>
      <Text style={styles.label}>Change Password</Text>
      <TextInput
        style={styles.inputFull}
        placeholder="New Password"
        placeholderTextColor={colors.placeholder}
        secureTextEntry
        value={newPw}
        onChangeText={setNewPw}
      />
      <TextInput
        style={styles.inputFull}
        placeholder="Confirm Password"
        placeholderTextColor={colors.placeholder}
        secureTextEntry
        value={confirmPw}
        onChangeText={setConfirmPw}
      />
      <Pressable style={[styles.btn, styles.btnInline]} onPress={handlePassword}>
        <Text style={styles.btnText}>Change</Text>
      </Pressable>

      <Pressable
        onPress={() =>
          confirmDanger('Delete all your map entries?', () =>
            deleteAllEntries(user.uid, profile.teamId)
          )
        }
      >
        <Text style={styles.dangerLink}>Delete all Entries</Text>
      </Pressable>
      <Pressable onPress={handleDeleteAccount}>
        <Text style={styles.dangerLink}>Delete Profile</Text>
      </Pressable>

      <Pressable style={styles.signOut} onPress={signOut}>
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}

function KV({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvLabel}>{label}</Text>
      <Text style={styles.kvValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  title: { fontFamily: fonts.pixel, fontSize: 26, color: colors.text },
  xp: { fontFamily: fonts.pixel, fontSize: 44, color: colors.accent, marginTop: 8 },
  username: { fontSize: 18, color: colors.text, marginTop: 8, marginBottom: 4 },
  levelRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 10 },
  levelText: { color: colors.accent, fontWeight: '800', fontSize: 16 },
  levelHint: { color: colors.placeholder, fontSize: 12 },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: colors.card, marginTop: 6, overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  kvBlock: { marginTop: 14 },
  kvRow: { flexDirection: 'row', marginBottom: 4 },
  kvLabel: { width: 130, color: colors.text, fontSize: 15 },
  kvValue: { flex: 1, color: colors.accent, fontSize: 15, fontWeight: '600' },
  section: { fontSize: 20, color: colors.text, fontWeight: '800', marginTop: 30, marginBottom: 12 },
  label: { color: colors.text, fontWeight: '700', marginBottom: 8 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: {
    flex: 1, backgroundColor: colors.inputBg, borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 11, color: colors.inputText, fontSize: 15,
  },
  inputFull: {
    backgroundColor: colors.inputBg, borderRadius: 10, marginBottom: 10,
    paddingHorizontal: 14, paddingVertical: 11, color: colors.inputText, fontSize: 15,
  },
  btn: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 11 },
  btnInline: { alignSelf: 'flex-start' },
  btnText: { color: colors.onAccent, fontWeight: '800' },
  toggle: { backgroundColor: colors.card, borderRadius: 10, padding: 14, marginTop: 4 },
  toggleText: { color: colors.accent, fontWeight: '700' },
  dangerLink: { color: colors.danger, fontWeight: '800', fontStyle: 'italic', fontSize: 16, marginTop: 22 },
  signOut: { marginTop: 32, marginBottom: 40 },
  signOutText: { color: colors.linkMuted, fontWeight: '600' },
});
