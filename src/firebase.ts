import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type User } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const PLATFORM_SUPER_ADMIN_EMAIL = 'awadh.a.1987@gmail.com';
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_AUTH_DOMAIN = firebaseConfig.authDomain;

export function isPlatformSuperAdminUser(user: User | null | undefined): boolean {
  if (!user || user.isAnonymous || !user.email) {
    return false;
  }
  return user.email.trim().toLowerCase() === PLATFORM_SUPER_ADMIN_EMAIL;
}

export function formatFirebaseAuthError(error: unknown, lang: 'en' | 'ar' = 'en'): string {
  const isAr = lang === 'ar';
  const code =
    typeof error === 'object' && error !== null && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';
  const rawMsg = error instanceof Error ? error.message : String(error || '');
  const host = typeof window !== 'undefined' ? window.location.hostname : 'marketing-ye.online';

  if (code === 'auth/unauthorized-domain' || rawMsg.includes('auth/unauthorized-domain')) {
    return isAr
      ? `النطاق (${host}) غير مضاف إلى النطاقات المصرح بها في Firebase Authentication للمشروع (${FIREBASE_PROJECT_ID}). أضف النطاق في Firebase Console ← Authentication ← Settings ← Authorized domains ثم أعد المحاولة.`
      : `Domain "${host}" is not authorized in Firebase Authentication for project "${FIREBASE_PROJECT_ID}". Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains, then retry Google Sign-In.`;
  }
  if (code === 'auth/popup-blocked' || rawMsg.includes('auth/popup-blocked')) {
    return isAr
      ? 'قام المتصفح بحظر نافذة تسجيل الدخول المنبثقة. سيتم التحويل تلقائياً عبر إعادة التوجيه.'
      : 'Browser blocked the Google sign-in popup. Switching automatically to redirect sign-in.';
  }
  if (code === 'auth/popup-closed-by-user' || rawMsg.includes('auth/popup-closed-by-user')) {
    return isAr
      ? 'تم إغلاق نافذة تسجيل الدخول بحساب جوجل قبل إتمام العملية.'
      : 'Google sign-in popup was closed before completing authentication.';
  }
  if (code === 'auth/cancelled-popup-request' || rawMsg.includes('auth/cancelled-popup-request')) {
    return isAr
      ? 'توجد نافذة تسجيل دخول مفتوحة بالفعل. يرجى إكمالها أو إغلاقها والمحاولة مرة أخرى.'
      : 'A Google sign-in popup is already open. Complete or close it and try again.';
  }
  if (code === 'auth/operation-not-allowed' || rawMsg.includes('auth/operation-not-allowed')) {
    return isAr
      ? `مزود تسجيل الدخول بحساب Google غير مفعّل في مشروع Firebase (${FIREBASE_PROJECT_ID}). فعّله من Firebase Console ← Authentication ← Sign-in method.`
      : `Google Sign-In provider is not enabled in Firebase project "${FIREBASE_PROJECT_ID}". Enable it in Firebase Console → Authentication → Sign-in method.`;
  }
  if (code === 'auth/network-request-failed' || rawMsg.includes('auth/network-request-failed')) {
    return isAr
      ? 'تعذر الاتصال بخدمة مصادقة Google/Firebase. تحقق من اتصال الإنترنت وأعد المحاولة.'
      : 'Network error while reaching Google/Firebase Authentication. Please check your connection and retry.';
  }
  return isAr
    ? `فشل تسجيل الدخول بحساب جوجل${code ? ` (${code})` : ''}: ${rawMsg || 'خطأ غير معروف'}`
    : `Google sign-in failed${code ? ` (${code})` : ''}: ${rawMsg || 'Unknown error'}`;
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

async function testConnection() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
