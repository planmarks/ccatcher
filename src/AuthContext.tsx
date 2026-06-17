// src/AuthContext.tsx
// Wraps the app and exposes the current user + helpers. Translates the
// username the user types into a synthetic email for Firebase Auth.

import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  deleteUser,
  User,
} from 'firebase/auth';
import { auth } from './firebase';
import {
  createUserProfile,
  isUsernameTaken,
  watchUserProfile,
  deleteAllUserData,
  UserProfile,
} from './firestore';
import { levelForScore } from './leveling';

// Usernames are case-insensitive; we lowercase before building the email.
const EMAIL_DOMAIN = 'cameraspotter.app';
const toEmail = (username: string) =>
  `${username.trim().toLowerCase()}@${EMAIL_DOMAIN}`;

type AuthValue = {
  user: User | null;
  profile: UserProfile | null;
  initializing: boolean;
  signUp: (username: string, password: string) => Promise<void>;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  changePassword: (next: string) => Promise<void>;
  deleteAccount: (current: string) => Promise<void>;
  justLeveledUp: number | null;
  clearLevelUp: () => void;
};

const AuthContext = createContext<AuthValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [justLeveledUp, setJustLeveledUp] = useState<number | null>(null);
  // Last level we've seen for the signed-in user; null until the first profile
  // load so we don't congratulate on login.
  const lastLevel = useRef<number | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setInitializing(false);
    });
    return unsub;
  }, []);

  // Keep the Firestore profile (score, team, etc.) live while logged in, and
  // fire a one-shot level-up flag whenever the level increases.
  useEffect(() => {
    if (!user) {
      setProfile(null);
      lastLevel.current = null;
      return;
    }
    const unsub = watchUserProfile(user.uid, (p) => {
      setProfile(p);
      if (!p) return;
      const lvl = levelForScore(p.score);
      if (lastLevel.current !== null && lvl > lastLevel.current) {
        setJustLeveledUp(lvl);
      }
      lastLevel.current = lvl;
    });
    return unsub;
  }, [user]);

  const signUp = async (username: string, password: string) => {
    const clean = username.trim();
    if (clean.length < 3) throw new Error('Username must be 3+ characters');
    if (await isUsernameTaken(clean.toLowerCase()))
      throw new Error('That username is taken');
    const cred = await createUserWithEmailAndPassword(
      auth,
      toEmail(clean),
      password
    );
    await createUserProfile(cred.user.uid, clean);
  };

  const signIn = async (username: string, password: string) => {
    await signInWithEmailAndPassword(auth, toEmail(username), password);
  };

  const signOut = () => fbSignOut(auth);

  const changePassword = async (next: string) => {
    if (!user) throw new Error('Not signed in');
    try {
      await updatePassword(user, next);
    } catch (e: any) {
      // Firebase requires a recent login to change the password. If the session
      // is too old it asks the user to re-authenticate.
      if (e?.code === 'auth/requires-recent-login')
        throw new Error('Please sign out and sign back in, then try again.');
      throw e;
    }
  };

  const deleteAccount = async (current: string) => {
    if (!user || !user.email) throw new Error('Not signed in');
    const cred = EmailAuthProvider.credential(user.email, current);
    await reauthenticateWithCredential(user, cred);
    await deleteAllUserData(user.uid);
    await deleteUser(user);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        initializing,
        signUp,
        signIn,
        signOut,
        changePassword,
        deleteAccount,
        justLeveledUp,
        clearLevelUp: () => setJustLeveledUp(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
