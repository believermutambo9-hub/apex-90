import { applicationDefault, cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const resolvedProjectId =
  String(process.env.FIREBASE_PROJECT_ID || '').trim() || 'apex-90';

type ServiceAccountPayload = {
  project_id?: string;
  projectId?: string;
  client_email?: string;
  clientEmail?: string;
  private_key?: string;
  privateKey?: string;
};

function resolveCredential() {
  const rawJson = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawJson) {
    let account: ServiceAccountPayload;
    try {
      account = JSON.parse(rawJson) as ServiceAccountPayload;
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON must contain valid service-account JSON.');
    }

    const credentialProjectId = String(account.project_id || account.projectId || '').trim();
    const clientEmail = String(account.client_email || account.clientEmail || '').trim();
    const privateKey = String(account.private_key || account.privateKey || '').replace(/\\n/g, '\n').trim();

    if (!credentialProjectId || !clientEmail || !privateKey) {
      throw new Error('Firebase service-account JSON is missing project_id, client_email, or private_key.');
    }
    if (credentialProjectId !== resolvedProjectId) {
      throw new Error('Firebase service-account project does not match FIREBASE_PROJECT_ID.');
    }

    return cert({
      projectId: credentialProjectId,
      clientEmail,
      privateKey,
    });
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) {
    return applicationDefault();
  }

  // Application Default Credentials may be provided by a supported runtime.
  // On Render, configure FIREBASE_SERVICE_ACCOUNT_JSON or a mounted ADC file.
  return applicationDefault();
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: resolvedProjectId,
      credential: resolveCredential(),
    });

export const adminAuth = getAuth(adminApp);
