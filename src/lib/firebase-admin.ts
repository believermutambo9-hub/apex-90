import { applicationDefault, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const resolvedProjectId =
  String(process.env.FIREBASE_PROJECT_ID || '').trim() || 'apex-90';

const hasExplicitAdc = Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim());

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: resolvedProjectId,
      ...(hasExplicitAdc ? { credential: applicationDefault() } : {}),
    });

export const adminAuth = getAuth(adminApp);
