import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type UserCredential,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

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

export interface AuthDiagnostic {
  code: string;
  title: string;
  detail: string;
  domain?: string;
}

export const isFirebaseConfigured = Boolean(
  firebaseConfig &&
    firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.projectId !== 'remixed-project-id'
);

let app: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  authInstance = getAuth(app);
}

export const db = dbInstance;
export const auth = authInstance;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const firebaseConfigInfo = {
  projectId: firebaseConfig?.projectId || '',
  firestoreDatabaseId: firebaseConfig?.firestoreDatabaseId || '(default)',
  authDomain: firebaseConfig?.authDomain || '',
};

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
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

export async function testFirestoreConnection(): Promise<{
  connected: boolean;
  offline: boolean;
  message?: string;
}> {
  if (!db) {
    return { connected: false, offline: true, message: 'Firebase ยังไม่ได้ตั้งค่า' };
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { connected: true, offline: false };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return {
        connected: false,
        offline: true,
        message: 'ไม่สามารถเชื่อมต่อฐานข้อมูล Firebase ได้ (Client is offline)',
      };
    }
    // Permission denied on test/connection still confirms live reachability to Firestore server
    return { connected: true, offline: false };
  }
}

export function formatFirebaseAuthError(error: unknown): AuthDiagnostic {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/unauthorized-domain' || rawMessage.includes('auth/unauthorized-domain')) {
    return {
      code: 'auth/unauthorized-domain',
      domain: currentHost,
      title: 'โดเมนนี้ยังไม่ได้รับอนุญาตใน Firebase Authentication',
      detail: currentHost
        ? `กรุณาเพิ่มโดเมน "${currentHost}" ใน Firebase Console → Authentication → Settings → Authorized domains`
        : 'กรุณาเพิ่มโดเมนของเว็บไซต์ใน Firebase Console → Authentication → Settings → Authorized domains',
    };
  }

  if (code === 'auth/popup-blocked' || rawMessage.includes('auth/popup-blocked')) {
    return {
      code: 'auth/popup-blocked',
      title: 'เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป (Pop-up)',
      detail: 'กรุณาอนุญาตป๊อปอัป (Allow Pop-ups) สำหรับเว็บไซต์นี้ในเบราว์เซอร์ แล้วลองกดเข้าสู่ระบบอีกครั้ง',
    };
  }

  if (code === 'auth/popup-closed-by-user' || rawMessage.includes('auth/popup-closed-by-user')) {
    return {
      code: 'auth/popup-closed-by-user',
      title: 'ปิดหน้าต่างเข้าสู่ระบบก่อนเสร็จสมบูรณ์',
      detail: 'กรุณากดปุ่มเข้าสู่ระบบด้วย Google และเลือกบัญชีให้เรียบร้อย',
    };
  }

  if (code === 'auth/cancelled-popup-request') {
    return {
      code: 'auth/cancelled-popup-request',
      title: 'มีคำขอเข้าสู่ระบบซ้อนกัน',
      detail: 'กรุณารอสักครู่แล้วกดเข้าสู่ระบบใหม่อีกครั้ง',
    };
  }

  if (code === 'auth/operation-not-allowed') {
    return {
      code: 'auth/operation-not-allowed',
      title: 'ยังไม่ได้เปิดใช้งาน Google Sign-In ในโปรเจกต์ Firebase',
      detail: 'กรุณาเปิดใช้งานผู้ให้บริการ Google ใน Firebase Console → Authentication → Sign-in method',
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      code: 'auth/network-request-failed',
      title: 'เชื่อมต่ออินเทอร์เน็ตหรือเซิร์ฟเวอร์ Google ไม่ได้',
      detail: 'กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง',
    };
  }

  return {
    code: code || 'auth/unknown',
    title: 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ',
    detail: rawMessage || 'ไม่สามารถยืนยันตัวตนได้ กรุณาลองใหม่อีกครั้ง',
  };
}

export async function consumeGoogleRedirectResult(): Promise<UserCredential | null> {
  if (!auth) return null;
  return getRedirectResult(auth);
}

export async function signInWithGoogle(): Promise<UserCredential | null> {
  if (!auth) throw new Error('Firebase Authentication ยังไม่ได้ตั้งค่า');
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    const isTopLevelWindow = typeof window !== 'undefined' && window.self === window.top;
    if (
      isTopLevelWindow &&
      (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment')
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw error;
  }
}

export async function signOutFirebase() {
  if (!auth) return;
  return signOut(auth);
}

