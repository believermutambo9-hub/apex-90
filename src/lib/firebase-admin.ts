import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const resolvedProjectId =
  String(process.env.FIREBASE_PROJECT_ID || '').trim() || 'apex-90';

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: resolvedProjectId,
    });

export const adminAuth = getAuth(adminApp);
