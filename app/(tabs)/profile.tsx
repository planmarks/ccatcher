// app/(tabs)/profile.tsx
import { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  Switch,
  Alert,
} from 'react-native';
import { useAuth } from '../../src/AuthContext';
import {
  setVisibility,
  deleteAllEntries,
  getTeam,
  getUserGlobalRank,
  getTeamGlobalRank,
} from '../../src/firestore';
import { colors, fonts, SCREEN_TOP } from '../../src/theme';
import { levelInfo } from '../../src/leveling';

export default function Profile() {
  const { user, profile, signOut, changePassword, deleteAccount } = useAuth();
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');

  const [rank, setRank] = useState<number | null>(null);
  const [teamName, setTeamName] = useState<string | null>(null);
  const [teamRank, setTeamRank] = useState<number | null>(null);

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

  const toggleVisibility = (next: boolean) =>
    setVisibility(user.uid, next ? 'public' : 'private').catch((e) =>
      Alert.alert('Error', e.message)
    );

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
    ) ?? Alert.alert('Delete account', 'Re-enter your password to confirm deletion.');

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Profile</Text>
      <Text style={styles.xp}>{profile.score}XP</Text>
      <Text style={styles.username}>{profile.username}</Text>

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

      <View style={styles.toggleRow}>
        <Text style={styles.toggleLabel}>Public Profile</Text>
        <Switch
          value={profile.visibility === 'public'}
          onValueChange={toggleVisibility}
          trackColor={{ true: colors.accent, false: '#3a3d52' }}
          thumbColor="#ffffff"
        />
      </View>

      <Text style={styles.pwLabel}>Change Password</Text>
      <TextInput
        style={styles.input}
        placeholder="New Password"
        placeholderTextColor={colors.placeholder}
        secureTextEntry
        value={newPw}
        onChangeText={setNewPw}
      />
      <TextInput
        style={styles.input}
        placeholder="Confirm Password"
        placeholderTextColor={colors.placeholder}
        secureTextEntry
        value={confirmPw}
        onChangeText={setConfirmPw}
      />
      <Pressable style={styles.changeBtn} onPress={handlePassword}>
        <Text style={styles.changeBtnText}>Change</Text>
      </Pressable>

      <View style={styles.dangerBlock}>
        <Pressable
          onPress={() =>
            confirmDanger('Delete all your map entries?', () =>
              deleteAllEntries(user.uid, profile.teamId)
            )
          }
        >
          <Text style={styles.dangerLink}>Delete all Entries</Text>
        </Pressable>
        <Text style={styles.warning}>
          Beware, this action will DELETE all your entries and remove your XP. This
          action can’t be undone.
        </Text>
      </View>

      <View style={styles.dangerBlock}>
        <Pressable onPress={handleDeleteAccount}>
          <Text style={styles.dangerLink}>Delete Profile</Text>
        </Pressable>
        <Text style={styles.warning}>
          Beware, this action will DELETE everything related to your profile. This
          action can’t be undone.
        </Text>
      </View>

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
  content: { paddingHorizontal: 20, paddingTop: SCREEN_TOP, paddingBottom: 48 },
  title: { fontFamily: fonts.pixel, fontSize: 26, color: colors.text },
  xp: { fontFamily: fonts.pixel, fontSize: 44, color: colors.accent, marginTop: 32 },
  username: { fontSize: 18, color: colors.text, marginTop: 10 },
  levelRow: {
    flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 12,
  },
  levelText: { color: colors.accent, fontWeight: '800', fontSize: 16 },
  levelHint: { color: colors.placeholder, fontSize: 12 },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: colors.card, marginTop: 6, overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  kvBlock: { marginTop: 30 },
  kvRow: { flexDirection: 'row', marginBottom: 6 },
  kvLabel: { width: 130, color: colors.text, fontSize: 15 },
  kvValue: { flex: 1, color: colors.accent, fontSize: 15, fontWeight: '600' },
  section: { fontSize: 22, color: colors.text, fontWeight: '800', marginTop: 44, marginBottom: 16 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toggleLabel: { color: colors.text, fontSize: 16, fontWeight: '700' },
  pwLabel: { color: colors.text, fontWeight: '800', fontSize: 16, marginTop: 36, marginBottom: 12 },
  input: {
    backgroundColor: colors.inputBg, borderRadius: 10, marginBottom: 10,
    paddingHorizontal: 14, paddingVertical: 11, color: colors.inputText, fontSize: 15,
  },
  changeBtn: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10, alignSelf: 'flex-start' },
  changeBtnText: { color: colors.onAccent, fontWeight: '800' },
  dangerBlock: { marginTop: 40 },
  dangerLink: { color: colors.danger, fontWeight: '800', fontStyle: 'italic', fontSize: 16 },
  warning: { color: '#878787', fontSize: 12, marginTop: 6, lineHeight: 17 },
  signOut: { marginTop: 40 },
  signOutText: { color: colors.linkMuted, fontWeight: '600' },
});
