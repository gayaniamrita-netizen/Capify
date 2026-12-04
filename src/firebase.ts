import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { AiProviderId, CapifyUser, Project } from './types/capify';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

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
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function toSafeFirestoreId(rawId: string): string {
  const cleaned = (rawId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export function mapFirebaseUser(user: User | null): CapifyUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email?.split('@')[0] || 'Creator',
    photoURL: user.photoURL || '',
    emailVerified: Boolean(user.emailVerified),
  };
}

export function subscribeAuthState(
  cb: (user: CapifyUser | null) => void
): Unsubscribe {
  return onAuthStateChanged(auth, (fbUser) => {
    cb(mapFirebaseUser(fbUser));
  });
}

export async function signInWithGmail(): Promise<CapifyUser> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  const mapped = mapFirebaseUser(cred.user);
  if (!mapped) {
    throw new Error('Could not complete Google sign-in.');
  }
  return mapped;
}

export async function signOutGmail(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserAccountDocs(
  user: CapifyUser,
  preferredProvider: AiProviderId,
  preferredModel: string
): Promise<{ preferredProvider?: AiProviderId; preferredModel?: string } | null> {
  const uid = toSafeFirestoreId(user.uid);
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let existingPrefs: { preferredProvider?: AiProviderId; preferredModel?: string } | null = null;
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName: (user.displayName || 'Creator').slice(0, 120),
        ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 512) } : {}),
        preferredProvider,
        preferredModel: (preferredModel || '').slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snap.data() as {
        preferredProvider?: AiProviderId;
        preferredModel?: string;
      };
      existingPrefs = {
        preferredProvider: data.preferredProvider,
        preferredModel: data.preferredModel,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  if (user.email) {
    const privPath = `users/${uid}/private/account`;
    const privRef = doc(db, 'users', uid, 'private', 'account');
    try {
      const privSnap = await getDoc(privRef);
      if (!privSnap.exists()) {
        await setDoc(privRef, {
          uid,
          email: user.email.slice(0, 254),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privPath);
    }
  }

  return existingPrefs;
}

export async function saveUserProviderPreference(
  uidRaw: string,
  preferredProvider: AiProviderId,
  preferredModel: string
): Promise<void> {
  const uid = toSafeFirestoreId(uidRaw);
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      preferredProvider,
      preferredModel: (preferredModel || '').slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function saveProjectToCloud(
  uidRaw: string,
  project: Project
): Promise<void> {
  const uid = toSafeFirestoreId(uidRaw);
  const projectId = toSafeFirestoreId(project.id);
  const path = `users/${uid}/projects/${projectId}`;
  const docRef = doc(db, 'users', uid, 'projects', projectId);

  const boundedPayload = {
    name: (project.name || 'Untitled').trim().slice(0, 140) || 'Untitled',
    lookId: (project.lookId || 'lime-star-pop').slice(0, 80),
    aspectRatio: project.aspectRatio,
    style: project.style,
    lines: (project.lines || []).slice(0, 400),
    layers: (project.layers || []).slice(0, 6),
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(docRef);
    if (!existing.exists()) {
      await setDoc(docRef, {
        id: projectId,
        ownerId: uid,
        ...boundedPayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, boundedPayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProjectFromCloud(
  uidRaw: string,
  projectIdRaw: string
): Promise<void> {
  const uid = toSafeFirestoreId(uidRaw);
  const projectId = toSafeFirestoreId(projectIdRaw);
  const path = `users/${uid}/projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserCloudProjects(
  uidRaw: string,
  onProjects: (projects: Project[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const uid = toSafeFirestoreId(uidRaw);
  const path = `users/${uid}/projects`;
  const q = query(
    collection(db, 'users', uid, 'projects'),
    where('ownerId', '==', uid)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Project[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as {
          id?: string;
          name?: string;
          lookId?: string;
          aspectRatio?: Project['aspectRatio'];
          style?: Project['style'];
          lines?: Project['lines'];
          layers?: Project['layers'];
          updatedAt?: { toDate?: () => Date } | string;
        };
        if (!d.name || !d.style || !Array.isArray(d.lines)) return;
        const updatedIso =
          typeof d.updatedAt === 'string'
            ? d.updatedAt
            : d.updatedAt && typeof d.updatedAt.toDate === 'function'
              ? d.updatedAt.toDate().toISOString()
              : new Date().toISOString();
        list.push({
          id: d.id || docSnap.id,
          name: d.name,
          lookId: d.lookId || 'lime-star-pop',
          aspectRatio: d.aspectRatio || '9:16',
          style: d.style,
          lines: d.lines,
          layers: Array.isArray(d.layers) ? d.layers : [],
          updatedAt: updatedIso,
        });
      });
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onProjects(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
