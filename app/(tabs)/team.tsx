// app/(tabs)/team.tsx
import { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  Modal,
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
  lookupUsername,
  getTeamMembers,
  getTeamGlobalRank,
  Team,
  UserProfile,
} from '../../src/firestore';
import { colors, fonts, SCREEN_TOP } from '../../src/theme';

export default function TeamScreen() {
  const { user, profile } = useAuth();
  const [team, setTeam] = useState<Team | null>(null);
  const [invites, setInvites] = useState<any[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [teamRank, setTeamRank] = useState<number | null>(null);

  const [teamName, setTeamName] = useState('');
  const [inviteName, setInviteName] = useState('');

  // Dialogs
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [appointOpen, setAppointOpen] = useState(false);
  const [appointValue, setAppointValue] = useState('');
  const [appointError, setAppointError] = useState('');

  useEffect(() => {
    if (!user) return;
    return watchMyInvites(user.uid, setInvites);
  }, [user]);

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

  const openRename = () => {
    setRenameValue(team?.name ?? '');
    setRenameOpen(true);
  };
  const handleRename = async () => {
    if (!team || !renameValue.trim()) return;
    try {
      await renameTeam(team.id!, renameValue.trim());
      setRenameOpen(false);
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const openAppoint = () => {
    setAppointValue('');
    setAppointError('');
    setAppointOpen(true);
  };
  const handleAppoint = async () => {
    if (!team || !appointValue.trim()) return;
    setAppointError('');
    try {
      const uid = await lookupUsername(appointValue.trim().toLowerCase());
      if (!uid) return setAppointError("This user doesn't exist.");
      await appointAdmin(team.id!, uid);
      setAppointOpen(false);
    } catch (e: any) {
      setAppointError(e.message);
    }
  };

  const handleLeave = () =>
    Alert.alert('Leave team?', "You'll lose your team affiliation.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: () =>
          leaveTeam(user.uid, team!, profile.score).catch((e) => Alert.alert('Error', e.message)),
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
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Team</Text>

      <KV label="Team Affiliation" value={team ? team.name : 'None'} />
      {!team && (
        <Text style={styles.helper}>
          Currently you’re not a part of any team. To join a team, you must receive an
          invitation. To Create a team, choose a name and press Create.
        </Text>
      )}
      {team && (
        <>
          <KV label="Members" value={String(team.members.length)} />
          <KV label="Total Score" value={`${team.score} XP`} />
          <KV label="Your rank in team" value={myTeamRank > 0 ? `#${myTeamRank}` : '—'} />
          <KV label="Team rank" value={teamRank ? `#${teamRank}` : '—'} />
        </>
      )}

      {/* ---- No team: create + requests ---- */}
      {!team && (
        <>
          <Text style={[styles.section, { marginTop: 44 }]}>Create Team</Text>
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
              <Text style={[styles.section, { marginTop: 44 }]}>Requests</Text>
              {invites.map((inv) => (
                <View key={inv.id} style={styles.inviteCard}>
                  <Text style={styles.inviteText}>
                    {(inv.invitedByUsername ?? 'Someone')} invited you to {inv.teamName} team
                  </Text>
                  <View style={styles.row}>
                    <Pressable
                      style={styles.primaryBtn}
                      onPress={() =>
                        acceptInvite(inv.id, inv.teamId, user.uid, profile.score).catch((e) =>
                          Alert.alert('Error', e.message)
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

      {/* ---- Admin: invite + settings ---- */}
      {team && isAdmin && (
        <>
          <Text style={[styles.section, { marginTop: 40 }]}>Invite</Text>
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

          <Text style={[styles.section, { marginTop: 40 }]}>Team Settings</Text>
          <Pressable style={[styles.settingBtn]} onPress={openRename}>
            <Text style={styles.settingBtnText}>Change Name</Text>
          </Pressable>
          <Pressable style={[styles.settingBtn, { marginTop: 12 }]} onPress={openAppoint}>
            <Text style={styles.settingBtnText}>Appoint Admin</Text>
          </Pressable>

          <View style={styles.dangerBlock}>
            <Pressable onPress={handleDissolve}>
              <Text style={styles.dangerLink}>Dissolve Team</Text>
            </Pressable>
            <Text style={styles.warning}>
              Beware, Dissolving a Team can’t be undone. All team progress will be lost.
            </Text>
          </View>
        </>
      )}

      {/* ---- Leave (members + admins) ---- */}
      {team && (
        <View style={styles.dangerBlock}>
          <Pressable onPress={handleLeave}>
            <Text style={styles.dangerLink}>Leave Team</Text>
          </Pressable>
          <Text style={styles.warning}>
            Beware, Leaving a Team will remove your rank. This action can’t be undone.
          </Text>
        </View>
      )}

      {/* ---- Change Name dialog ---- */}
      <Modal visible={renameOpen} transparent animationType="fade" onRequestClose={() => setRenameOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Change Team Name</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="New team name"
              placeholderTextColor={colors.placeholder}
              value={renameValue}
              onChangeText={setRenameValue}
            />
            <View style={styles.row}>
              <Pressable style={[styles.modalBtn, styles.ghostBtn]} onPress={() => setRenameOpen(false)}>
                <Text style={styles.ghostBtnText}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.modalBtn, styles.primaryBtn]} onPress={handleRename}>
                <Text style={styles.primaryBtnText}>Confirm</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ---- Appoint Admin dialog ---- */}
      <Modal visible={appointOpen} transparent animationType="fade" onRequestClose={() => setAppointOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Appoint Admin</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Username"
              placeholderTextColor={colors.placeholder}
              autoCapitalize="none"
              value={appointValue}
              onChangeText={setAppointValue}
            />
            {!!appointError && <Text style={styles.modalError}>{appointError}</Text>}
            <View style={styles.row}>
              <Pressable style={[styles.modalBtn, styles.ghostBtn]} onPress={() => setAppointOpen(false)}>
                <Text style={styles.ghostBtnText}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.modalBtn, styles.primaryBtn]} onPress={handleAppoint}>
                <Text style={styles.primaryBtnText}>Confirm</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
  title: { fontFamily: fonts.pixel, fontSize: 26, color: colors.text, marginBottom: 24 },
  kvRow: { flexDirection: 'row', marginBottom: 6 },
  kvLabel: { width: 165, color: colors.text, fontSize: 15 },
  kvValue: { flex: 1, color: colors.accent, fontSize: 15, fontWeight: '600' },
  helper: { color: '#878787', fontSize: 13, marginTop: 8, lineHeight: 19 },
  section: { fontSize: 22, fontWeight: '800', color: colors.text, marginBottom: 14 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: {
    flex: 1, backgroundColor: colors.inputBg, borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 11, color: colors.inputText, fontSize: 15,
  },
  primaryBtn: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 11 },
  primaryBtnText: { color: colors.onAccent, fontWeight: '800' },
  ghostBtn: { borderWidth: 1.5, borderColor: colors.accent, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 9 },
  ghostBtnText: { color: colors.accent, fontWeight: '800' },
  settingBtn: { backgroundColor: colors.accent, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 18, alignSelf: 'flex-start' },
  settingBtnText: { color: colors.onAccent, fontWeight: '800' },
  inviteCard: { marginBottom: 14 },
  inviteText: { color: colors.linkMuted, marginBottom: 10 },
  dangerBlock: { marginTop: 36 },
  dangerLink: { color: colors.danger, fontWeight: '800', fontStyle: 'italic', fontSize: 16 },
  warning: { color: '#878787', fontSize: 12, marginTop: 6, lineHeight: 17 },
  // Dialogs
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 28 },
  modalCard: { alignSelf: 'stretch', backgroundColor: colors.bg, borderRadius: 16, borderWidth: 1.5, borderColor: colors.accent, padding: 22 },
  modalTitle: { color: colors.text, fontWeight: '800', fontSize: 18, marginBottom: 14 },
  modalInput: {
    backgroundColor: colors.inputBg, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11,
    color: colors.inputText, fontSize: 15, marginBottom: 12,
  },
  modalError: { color: colors.danger, marginBottom: 12, fontWeight: '600' },
  modalBtn: { flex: 1, alignItems: 'center', borderRadius: 10, paddingVertical: 12 },
});
