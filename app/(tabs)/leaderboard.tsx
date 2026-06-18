// app/(tabs)/leaderboard.tsx
import { useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  FlatList,
  RefreshControl,
} from 'react-native';
import { useAuth } from '../../src/AuthContext';
import {
  topUsers,
  topTeams,
  getTeam,
  getUserGlobalRank,
  getTeamGlobalRank,
  UserProfile,
  Team,
} from '../../src/firestore';
import { colors, fonts, SCREEN_TOP } from '../../src/theme';

type Tab = 'users' | 'teams';

export default function Leaderboard() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<Tab>('users');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const [myRank, setMyRank] = useState<number | null>(null);
  const [teamStat, setTeamStat] = useState<{ score: number; rank: number } | null>(null);

  const load = async () => {
    setRefreshing(true);
    try {
      const [u, t] = await Promise.all([topUsers(50), topTeams(50)]);
      setUsers(u);
      setTeams(t);
      if (profile) {
        setMyRank(await getUserGlobalRank(profile.score));
        if (profile.teamId) {
          const team = await getTeam(profile.teamId);
          if (team) setTeamStat({ score: team.score, rank: await getTeamGlobalRank(team.score) });
        } else {
          setTeamStat(null);
        }
      }
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.score, profile?.teamId]);

  const rows = tab === 'users' ? users : teams;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Leaderboard</Text>

      {/* My Score card */}
      <View style={styles.card}>
        <View style={styles.cardCol}>
          <Stat label="Score" value={`${profile?.score ?? 0}`} />
          <Stat label="Rank" value={myRank ? `#${myRank}` : '—'} />
        </View>
        {teamStat && (
          <View style={styles.cardCol}>
            <Stat label="Team Score" value={`${teamStat.score}`} />
            <Stat label="Team Rank" value={`#${teamStat.rank}`} />
          </View>
        )}
      </View>

      <View style={styles.tabs}>
        {(['users', 'teams'] as Tab[]).map((t) => (
          <Pressable
            key={t}
            onPress={() => setTab(t)}
            style={[styles.tab, tab === t && styles.tabActive]}
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
              {t === 'users' ? 'Top Users' : 'Top Teams'}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.headerRow}>
        <Text style={[styles.hCell, styles.cPlace]}>Place</Text>
        <Text style={[styles.hCell, styles.cName]}>
          {tab === 'users' ? 'Username' : 'Team name'}
        </Text>
        <Text style={[styles.hCell, styles.cScore]}>Score</Text>
      </View>

      <FlatList
        data={rows as any[]}
        keyExtractor={(item, i) => (tab === 'users' ? item.uid : item.id) ?? String(i)}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={load} tintColor={colors.accent} />
        }
        renderItem={({ item, index }) => {
          const top = index === 0;
          const tint = top ? colors.accent : colors.text;
          return (
            <View style={styles.rowItem}>
              <Text style={[styles.cPlace, { color: tint, fontWeight: '700' }]}>#{index + 1}</Text>
              <Text style={[styles.cName, { color: tint }]}>
                {tab === 'users' ? item.username : item.name}
              </Text>
              <Text style={[styles.cScore, { color: tint, fontWeight: '700' }]}>{item.score}</Text>
            </View>
          );
        }}
        ListEmptyComponent={
          <Text style={styles.empty}>No entries yet — go tag some cameras!</Text>
        }
      />
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20, paddingTop: SCREEN_TOP },
  title: { fontFamily: fonts.pixel, fontSize: 26, color: colors.text, marginBottom: 16 },
  card: {
    flexDirection: 'row', gap: 28, borderWidth: 1, borderColor: colors.accent,
    borderRadius: 12, padding: 16, marginBottom: 24,
  },
  cardCol: { gap: 4 },
  statRow: { flexDirection: 'row' },
  statLabel: { width: 96, color: colors.text, fontSize: 15 },
  statValue: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  tabs: {
    flexDirection: 'row', borderRadius: 10, borderWidth: 2, borderColor: colors.accent,
    overflow: 'hidden', marginBottom: 16,
  },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center' },
  tabActive: { backgroundColor: colors.accent },
  tabText: { color: colors.text, fontWeight: '700' },
  tabTextActive: { color: colors.onAccent },
  headerRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  hCell: { color: colors.text, fontWeight: '700' },
  cPlace: { width: 64 },
  cName: { flex: 1 },
  cScore: { width: 64, textAlign: 'right' },
  rowItem: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#1c1f30',
  },
  empty: { textAlign: 'center', color: colors.placeholder, marginTop: 40 },
});
