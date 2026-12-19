import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import sheetsOAuthConfig from './sheets-oauth-config.json';

// Primary Firebase App (Firestore database + User Authentication)
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export { RecaptchaVerifier, signInWithPhoneNumber, type ConfirmationResult };

const primaryGoogleProvider = new GoogleAuthProvider();
primaryGoogleProvider.setCustomParameters({ prompt: 'select_account' });

// Secondary Firebase App dedicated to Google Sheets Workspace OAuth token retrieval
const sheetsApp = initializeApp(sheetsOAuthConfig, 'sheets-oauth');
const sheetsAuth = getAuth(sheetsApp);

export const SHEETS_SCOPES = ['https://www.googleapis.com/auth/spreadsheets'] as const;

const sheetsGoogleProvider = new GoogleAuthProvider();
for (const scope of SHEETS_SCOPES) {
  sheetsGoogleProvider.addScope(scope);
}
sheetsGoogleProvider.setCustomParameters({ prompt: 'consent' });

// Strictly in-memory OAuth access token cache for Google Sheets API (never persisted to storage)
let cachedSheetsAccessToken: string | null = null;
let isSigningInSheets = false;

export const initSheetsAuth = (
  onReady?: (user: User, token: string) => void,
  onNeedsAuth?: () => void
) => {
  return onAuthStateChanged(sheetsAuth, (user) => {
    if (user && cachedSheetsAccessToken) {
      onReady?.(user, cachedSheetsAccessToken);
    } else if (!isSigningInSheets) {
      cachedSheetsAccessToken = null;
      onNeedsAuth?.();
    }
  });
};

export async function signInCustomerOrOwner(): Promise<User> {
  const result = await signInWithPopup(auth, primaryGoogleProvider);
  return result.user;
}

export async function signOutStore(): Promise<void> {
  await signOut(auth);
}

export async function connectGoogleSheetsAuth(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningInSheets = true;
    const result = await signInWithPopup(sheetsAuth, sheetsGoogleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Sheets access token.');
    }
    cachedSheetsAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedSheetsAccessToken };
  } finally {
    isSigningInSheets = false;
  }
}

export function getSheetsAccessToken(): string | null {
  return cachedSheetsAccessToken;
}

export async function disconnectGoogleSheetsAuth(): Promise<void> {
  cachedSheetsAccessToken = null;
  await signOut(sheetsAuth);
}

// Startup Firestore connectivity check
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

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
  path: string | null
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
