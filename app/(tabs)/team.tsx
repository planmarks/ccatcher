// app/(tabs)/team.tsx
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
  createTeam,
  watchTeam,
  renameTeam,
  appointAdmin,
  inviteToTeam,
  watchMyInvites,
  acceptInvite,
  declineInvite,
  leaveTeam,
  dissolveTeam,
  clearMyTeam,
  getTeamMembers,
  getTeamGlobalRank,
  Team,
  UserProfile,
} from '../../src/firestore';
import { colors } from '../../src/theme';

export default function TeamScreen() {
  const { user, profile } = useAuth();
  const [team, setTeam] = useState<Team | null>(null);
  const [invites, setInvites] = useState<any[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [teamRank, setTeamRank] = useState<number | null>(null);

  const [teamName, setTeamName] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [rename, setRename] = useState('');
  const [picking, setPicking] = useState(false);

  // Incoming invites
  useEffect(() => {
    if (!user) return;
    return watchMyInvites(user.uid, setInvites);
  }, [user]);

  // Live team doc. If it has been dissolved (null while we still point at it),
  // clear our own stale teamId — we can't write other members' docs.
  useEffect(() => {
    if (!user || !profile?.teamId) {
      setTeam(null);
      return;
    }
    const teamId = profile.teamId;
    return watchTeam(teamId, (t) => {
      setTeam(t);
      if (t === null) clearMyTeam(user.uid).catch(() => {});
    });
  }, [user, profile?.teamId]);

  // Member profiles (for member count, your in-team rank, admin picker) + the
  // team's global rank.
  useEffect(() => {
    if (!team?.id) {
      setMembers([]);
      setTeamRank(null);
      return;
    }
    let alive = true;
    getTeamMembers(team.members).then((m) => alive && setMembers(m));
    getTeamGlobalRank(team.score).then((r) => alive && setTeamRank(r));
    return () => {
      alive = false;
    };
  }, [team?.id, team?.members.length, team?.score]);

  if (!user || !profile) return null;

  const isAdmin = !!team?.admins.includes(user.uid);
  const myTeamRank = members.findIndex((m) => m.uid === user.uid) + 1;

  const handleCreate = async () => {
    if (!teamName.trim()) return;
    try {
      await createTeam(user.uid, teamName.trim());
      setTeamName('');
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleInvite = async () => {
    if (!team || !inviteName.trim()) return;
    try {
      await inviteToTeam(team.id!, team.name, inviteName.trim().toLowerCase(), user.uid);
      setInviteName('');
      Alert.alert('Sent', 'Invitation sent.');
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleRename = async () => {
    if (!team || !rename.trim()) return;
    try {
      await renameTeam(team.id!, rename.trim());
      setRenaming(false);
      setRename('');
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleAppoint = (memberUid: string, name: string) =>
    Alert.alert('Appoint admin', `Make ${name} an admin?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Appoint',
        onPress: () => {
          setPicking(false);
          appointAdmin(team!.id!, memberUid).catch((e) =>
            Alert.alert('Error', e.message)
          );
        },
      },
    ]);

  const handleLeave = () =>
    Alert.alert('Leave team?', "You'll lose your team affiliation.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: () =>
          leaveTeam(user.uid, team!, profile.score).catch((e) =>
            Alert.alert('Error', e.message)
          ),
      },
    ]);

  const handleDissolve = () =>
    Alert.alert('Dissolve team?', 'This permanently deletes the team.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Dissolve',
        style: 'destructive',
        onPress: () =>
          dissolveTeam(team!.id!)
            .then(() => clearMyTeam(user.uid))
            .catch((e) => Alert.alert('Error', e.message)),
      },
    ]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 20 }}>
      <Text style={styles.title}>Team</Text>

      {/* Affiliation / stats block */}
      <KV label="Team Affiliation" value={team ? team.name : 'None'} />
      {team && (
        <>
          <KV label="Members" value={String(team.members.length)} />
          <KV label="Total Score" value={`${team.score} XP`} />
          <KV
            label="Your rank in team"
            value={myTeamRank > 0 ? `#${myTeamRank}` : '—'}
          />
          <KV label="Team rank" value={teamRank ? `#${teamRank}` : '—'} />
        </>
      )}

      {/* ---- No team: create + requests ---- */}
      {!team && (
        <>
          <Text style={styles.section}>Create Team</Text>
          <View style={styles.row}>
            <TextInput
              style={styles.input}
              placeholder="Team name"
              placeholderTextColor={colors.placeholder}
              value={teamName}
              onChangeText={setTeamName}
            />
            <Pressable style={styles.primaryBtn} onPress={handleCreate}>
              <Text style={styles.primaryBtnText}>Create</Text>
            </Pressable>
          </View>

          {invites.length > 0 && (
            <>
              <Text style={styles.section}>Requests</Text>
              {invites.map((inv) => (
                <View key={inv.id} style={styles.inviteCard}>
                  <Text style={styles.inviteText}>
                    {(inv.invitedByUsername ?? 'Someone')} invited you to{' '}
                    {inv.teamName} team
                  </Text>
                  <View style={styles.row}>
                    <Pressable
                      style={styles.primaryBtn}
                      onPress={() =>
                        acceptInvite(inv.id, inv.teamId, user.uid, profile.score).catch(
                          (e) => Alert.alert('Error', e.message)
                        )
                      }
                    >
                      <Text style={styles.primaryBtnText}>Accept</Text>
                    </Pressable>
                    <Pressable style={styles.ghostBtn} onPress={() => declineInvite(inv.id)}>
                      <Text style={styles.ghostBtnText}>Decline</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </>
          )}
        </>
      )}

      {/* ---- Admin controls ---- */}
      {team && isAdmin && (
        <>
          <Text style={styles.section}>Team Settings</Text>

          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>Team Name</Text>
            <Pressable style={styles.primaryBtn} onPress={() => { setRenaming((v) => !v); setRename(team.name); }}>
              <Text style={styles.primaryBtnText}>Change</Text>
            </Pressable>
          </View>
          {renaming && (
            <View style={styles.row}>
              <TextInput
                style={styles.input}
                placeholder="New team name"
                placeholderTextColor={colors.placeholder}
                value={rename}
                onChangeText={setRename}
              />
              <Pressable style={styles.primaryBtn} onPress={handleRename}>
                <Text style={styles.primaryBtnText}>Save</Text>
              </Pressable>
            </View>
          )}

          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>Appoint Admin</Text>
            <Pressable style={styles.primaryBtn} onPress={() => setPicking((v) => !v)}>
              <Text style={styles.primaryBtnText}>Change</Text>
            </Pressable>
          </View>
          {picking && (
            <View style={styles.pickerBox}>
              {members.filter((m) => !team.admins.includes(m.uid)).length === 0 ? (
                <Text style={styles.muted}>No other members to appoint.</Text>
              ) : (
                members
                  .filter((m) => !team.admins.includes(m.uid))
                  .map((m) => (
                    <Pressable
                      key={m.uid}
                      style={styles.pickerRow}
                      onPress={() => handleAppoint(m.uid, m.username)}
                    >
                      <Text style={styles.pickerName}>{m.username}</Text>
                      <Text style={styles.pickerScore}>{m.score} XP</Text>
                    </Pressable>
                  ))
              )}
            </View>
          )}

          <Text style={[styles.settingLabel, { marginTop: 18 }]}>Invite</Text>
          <View style={styles.row}>
            <TextInput
              style={styles.input}
              placeholder="Username"
              placeholderTextColor={colors.placeholder}
              autoCapitalize="none"
              value={inviteName}
              onChangeText={setInviteName}
            />
            <Pressable style={styles.primaryBtn} onPress={handleInvite}>
              <Text style={styles.primaryBtnText}>Invite</Text>
            </Pressable>
          </View>

          <Pressable onPress={handleDissolve}>
            <Text style={styles.dangerLink}>Dissolve Team</Text>
          </Pressable>
        </>
      )}

      {/* ---- Leave (members + admins) ---- */}
      {team && (
        <Pressable onPress={handleLeave}>
          <Text style={styles.dangerLink}>Leave Team</Text>
        </Pressable>
      )}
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
  title: { fontSize: 32, fontWeight: '900', color: colors.text, marginBottom: 12 },
  section: { fontSize: 20, fontWeight: '800', color: colors.text, marginTop: 26, marginBottom: 12 },
  kvRow: { flexDirection: 'row', marginBottom: 4 },
  kvLabel: { width: 165, color: colors.text, fontSize: 15 },
  kvValue: { flex: 1, color: colors.accent, fontSize: 15, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: {
    flex: 1, backgroundColor: colors.inputBg, borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 11, color: colors.inputText, fontSize: 15,
  },
  primaryBtn: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 11 },
  primaryBtnText: { color: colors.onAccent, fontWeight: '800' },
  ghostBtn: { borderWidth: 1.5, borderColor: colors.accent, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 9 },
  ghostBtnText: { color: colors.accent, fontWeight: '800' },
  inviteCard: { marginBottom: 14 },
  inviteText: { color: colors.linkMuted, marginBottom: 10 },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  settingLabel: { color: colors.text, fontSize: 16, fontWeight: '600' },
  pickerBox: { marginTop: 10, backgroundColor: colors.card, borderRadius: 10, overflow: 'hidden' },
  pickerRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: '#23263a',
  },
  pickerName: { color: colors.text, fontWeight: '600' },
  pickerScore: { color: colors.accent, fontWeight: '700' },
  muted: { color: colors.placeholder, padding: 14 },
  dangerLink: { color: colors.danger, fontWeight: '800', fontStyle: 'italic', fontSize: 16, marginTop: 26 },
});
