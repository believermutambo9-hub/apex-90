import { initializeApp, getApps } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported, type Analytics } from 'firebase/analytics';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';

type ViteEnvMap = Record<string, string | undefined>;
const viteEnv: ViteEnvMap =
  typeof import.meta !== 'undefined' && 'env' in import.meta
    ? ((import.meta as unknown as { env?: ViteEnvMap }).env ?? {})
    : {};

const firebaseConfig = {
  apiKey: viteEnv.VITE_FIREBASE_API_KEY || 'AIzaSyCqTHKpSwBhyS3FagaeT1HhNbxWFMYMeco',
  authDomain: viteEnv.VITE_FIREBASE_AUTH_DOMAIN || 'apex-90.firebaseapp.com',
  projectId: viteEnv.VITE_FIREBASE_PROJECT_ID || 'apex-90',
  storageBucket: viteEnv.VITE_FIREBASE_STORAGE_BUCKET || 'apex-90.firebasestorage.app',
  messagingSenderId: viteEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || '32623713021',
  appId: viteEnv.VITE_FIREBASE_APP_ID || '1:32623713021:web:326f96179b6d9be695fc94',
  measurementId: viteEnv.VITE_FIREBASE_MEASUREMENT_ID || 'G-NHXQV615G8',
};

const firestoreDatabaseId = viteEnv.VITE_FIREBASE_DATABASE_ID || '(default)';

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      experimentalForceLongPolling: true,
    },
    firestoreDatabaseId,
  );
} catch {
  dbInstance = getFirestore(app, firestoreDatabaseId);
}

export const db = dbInstance;
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

// Initialize Firebase Analytics only in supported browser contexts (never breaks SSR/iframes)
export let analytics: Analytics | null = null;
if (typeof window !== 'undefined' && firebaseConfig.measurementId) {
  void isAnalyticsSupported()
    .then((supported) => {
      if (supported && !analytics) {
        analytics = getAnalytics(app);
      }
    })
    .catch(() => {
      // Analytics is optional; ignore blocked trackers or restricted iframe storage.
    });
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function isTransientFirestoreError(error: unknown): boolean {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    msg.includes('the client is offline') ||
    msg.includes('could not reach cloud firestore backend')
  );
}

let connectionCheckStarted = false;

export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionCheckStarted) return true;
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  connectionCheckStarted = true;

  const hasValidConfig = Boolean(firebaseConfig.projectId && firebaseConfig.apiKey);
  if (!hasValidConfig) {
    console.error('Please check your Firebase configuration.');
    return false;
  }

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    if (code === 'permission-denied') return true;
    if (isTransientFirestoreError(error)) {
      console.warn(
        'Firestore backend temporarily unreachable; operating in offline mode until connectivity returns.',
      );
      return false;
    }
    console.warn('Firestore startup connectivity check failed:', error);
    return false;
  }
}
