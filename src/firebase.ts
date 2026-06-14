// src/firebase.ts
import { initializeApp, getApps, getApp } from 'firebase/app';
import { initializeAuth, getAuth } from 'firebase/auth';
import * as firebaseAuth from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';

// `getReactNativePersistence` only ships in Firebase's React Native build, which
// Metro resolves at runtime via the "react-native" export condition. It isn't in
// the default (web) type entry, so we read it dynamically to keep tsc happy.
const getReactNativePersistence = (
  firebaseAuth as unknown as {
    getReactNativePersistence?: (storage: unknown) => unknown;
  }
).getReactNativePersistence;

const firebaseConfig = {
  apiKey: 'AIzaSyCAegOyxxnzf8o_cT-pJPZ-QT67bbPnLTw',
  authDomain: 'camspotter-6e96c.firebaseapp.com',
  projectId: 'camspotter-6e96c',
  storageBucket: 'camspotter-6e96c.firebasestorage.app',
  messagingSenderId: '633582068483',
  appId: '1:633582068483:web:6f15efb09d19bc7546ff36',
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// Try to set up persistent login. If getReactNativePersistence isn't available
// in this Firebase build, fall back to in-memory auth so the app still runs.
let _auth;
try {
  if (typeof getReactNativePersistence === 'function') {
    _auth = initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage) as NonNullable<
        Parameters<typeof initializeAuth>[1]
      >['persistence'],
    });
  } else {
    _auth = getAuth(app);
  }
} catch {
  _auth = getAuth(app);
}

export const auth = _auth;
export const db = getFirestore(app);
export default app;