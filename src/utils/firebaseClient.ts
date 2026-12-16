import { getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getDatabase, ref } from 'firebase/database';

const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  databaseURL: env.VITE_FIREBASE_DATABASE_URL as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const firebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.databaseURL && firebaseConfig.projectId && firebaseConfig.appId
);

const defaultFirebaseApp = getApps().find((app) => app.name === '[DEFAULT]');
export const firebaseApp = firebaseConfigured
  ? (defaultFirebaseApp ?? initializeApp(firebaseConfig))
  : null;
export const firebaseAuth = firebaseApp ? getAuth(firebaseApp) : null;
export const firebaseDatabase = firebaseApp ? getDatabase(firebaseApp) : null;

export const MACHINE_ID = (env.VITE_FIREBASE_MACHINE_ID as string | undefined) || 'cocoflow-01';
export const machineDatabaseRef = (path = '') => {
  if (!firebaseDatabase) throw new Error('Firebase is not configured. Copy the Firebase values into .env.local and restart the app.');
  return ref(firebaseDatabase, `machines/${MACHINE_ID}${path ? `/${path}` : ''}`);
};
