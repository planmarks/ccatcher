// app/(auth)/login.tsx
import { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useAuth } from '../../src/AuthContext';
import { colors } from '../../src/theme';
import { Wordmark } from '../../src/components/wordmark';

type Tab = 'login' | 'register';

const LINKS = {
  github: 'https://github.com/planmarks',
  privacy: 'https://planmarks.eu/privacy-policy-2',
};
const openLink = (url: string) => {
  if (url.startsWith('http')) WebBrowser.openBrowserAsync(url);
};

export default function Login() {
  const { signIn, signUp } = useAuth();
  const [tab, setTab] = useState<Tab>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    if (!username || !password)
      return Alert.alert('Missing info', 'Enter a username and password.');
    if (tab === 'register' && password !== confirm)
      return Alert.alert('Check passwords', 'Passwords do not match.');
    setBusy(true);
    try {
      if (tab === 'login') await signIn(username, password);
      else await signUp(username, password);
    } catch (e: any) {
      Alert.alert('Something went wrong', friendly(e?.code) ?? e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.header}>
        <Wordmark size={40} version />
        <Text style={styles.tagline}>
          Gamified street camera spotting platform.{'\n'}For educational purposes only!
        </Text>
      </View>

      <View style={styles.tabs}>
        {(['login', 'register'] as Tab[]).map((t) => (
          <Pressable
            key={t}
            onPress={() => setTab(t)}
            style={[styles.tab, tab === t && styles.tabActive]}
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
              {t === 'login' ? 'Log In' : 'Register'}
            </Text>
          </Pressable>
        ))}
      </View>

      <TextInput
        style={styles.input}
        placeholder="Username"
        placeholderTextColor={colors.placeholder}
        autoCapitalize="none"
        value={username}
        onChangeText={setUsername}
      />
      <TextInput
        style={styles.input}
        placeholder="Password"
        placeholderTextColor={colors.placeholder}
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
      {tab === 'register' && (
        <TextInput
          style={styles.input}
          placeholder="Confirm Password"
          placeholderTextColor={colors.placeholder}
          secureTextEntry
          value={confirm}
          onChangeText={setConfirm}
        />
      )}

      <Pressable
        style={[styles.button, busy && { opacity: 0.6 }]}
        onPress={submit}
        disabled={busy}
      >
        <Text style={styles.buttonText}>{tab === 'login' ? 'Log In' : 'Register'}</Text>
      </Pressable>

      <Text style={styles.switch}>
        {tab === 'login' ? "Don't have a profile? " : 'Already have a profile? '}
        <Text
          style={styles.switchLink}
          onPress={() => setTab(tab === 'login' ? 'register' : 'login')}
        >
          {tab === 'login' ? 'Register Now' : 'Log In'}
        </Text>
      </Text>

      <View style={styles.footer}>
        <Text style={styles.footerLink} onPress={() => openLink(LINKS.github)}>
          GitHub Link
        </Text>
        <Text style={styles.footerLink} onPress={() => openLink(LINKS.privacy)}>
          Privacy Policy Link
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}

function friendly(code?: string) {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect username or password.';
    case 'auth/email-already-in-use':
      return 'That username is taken.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters.';
    default:
      return undefined;
  }
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: colors.bg },
  header: { alignItems: 'center', marginBottom: 40 },
  tagline: { color: colors.text, textAlign: 'center', marginTop: 18, fontSize: 15, lineHeight: 21 },
  tabs: {
    flexDirection: 'row', marginBottom: 20, borderRadius: 10,
    borderWidth: 2, borderColor: colors.accent, overflow: 'hidden',
  },
  tab: { flex: 1, paddingVertical: 11, alignItems: 'center' },
  tabActive: { backgroundColor: colors.accent },
  tabText: { color: colors.text, fontWeight: '700', fontSize: 16 },
  tabTextActive: { color: colors.onAccent },
  input: {
    backgroundColor: colors.inputBg, borderRadius: 10, color: colors.inputText,
    paddingHorizontal: 16, paddingVertical: 14, marginBottom: 12, fontSize: 16,
  },
  button: {
    backgroundColor: colors.accent, borderRadius: 10, paddingVertical: 14,
    alignItems: 'center', marginTop: 8,
  },
  buttonText: { color: colors.onAccent, fontWeight: '800', fontSize: 16 },
  switch: { textAlign: 'center', marginTop: 16, color: colors.text, fontSize: 14 },
  switchLink: { color: colors.accent, fontWeight: '800' },
  footer: {
    position: 'absolute', left: 24, right: 24, bottom: 28,
    flexDirection: 'row', justifyContent: 'space-between',
  },
  footerLink: { color: colors.linkMuted, fontStyle: 'italic', fontSize: 15 },
});
