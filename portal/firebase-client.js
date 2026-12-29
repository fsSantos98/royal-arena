import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  getFirestore,
  doc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  addDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';
import {
  createDefaultProfileData,
  applyArenaEventToProfile,
  normalizeHandle,
  suggestDefaultHandle,
  sanitizePhotoUrl,
  buildGoogleOnboardingDefaults,
} from '/arena/profileMetrics.js';

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

const PENDING_QUEUE_KEY = 'royal_arena_cloud_queue_v1';

let appInstance = null;
let authInstance = null;
let dbInstance = null;
let googleProvider = null;
let initPromise = null;

export function handleFirestoreError(error, operationType, path) {
  const user = authInstance?.currentUser || null;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid || null,
      email: user?.email || null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId || null,
      providerInfo:
        user?.providerData?.map((provider) => ({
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
  if (!dbInstance) return;
  try {
    await getDocFromServer(doc(dbInstance, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function initFirebase() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const res = await fetch('/firebase-applet-config.json', { cache: 'no-cache' });
    if (!res.ok) {
      throw new Error('Configuração do Firebase não encontrada.');
    }
    const cfg = await res.json();
    appInstance = getApps().length ? getApp() : initializeApp(cfg);
    // CRITICAL: Always pass cfg.firestoreDatabaseId explicitly
    dbInstance = getFirestore(appInstance, cfg.firestoreDatabaseId);
    authInstance = getAuth(appInstance);
    googleProvider = new GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: 'select_account' });

    if (typeof window !== 'undefined') {
      testConnection();
    }
    return { app: appInstance, auth: authInstance, db: dbInstance };
  })();
  return initPromise;
}

export function formatAuthErrorMessage(err) {
  const code = err?.code || '';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  switch (code) {
    case 'auth/unauthorized-domain':
      return `Domínio "${host}" não está autorizado no Firebase Auth. Abra pelo link oficial de preview ou adicione "${host}" em Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/popup-blocked':
      return 'O navegador bloqueou a janela do Google. Permita pop-ups para este site ou abra a página em uma nova aba.';
    case 'auth/popup-closed-by-user':
      return 'Login cancelado: a janela do Google foi fechada antes de concluir.';
    case 'auth/cancelled-popup-request':
      return 'Outra tentativa de login já estava aberta. Tente novamente.';
    case 'auth/operation-not-allowed':
      return 'O provedor de login Google está desativado no Firebase Console.';
    case 'auth/network-request-failed':
      return 'Falha de rede ao conectar com o Google. Verifique sua conexão ou bloqueadores de anúncios.';
    case 'auth/internal-error':
      return 'Erro interno no login do Google. Se estiver dentro de uma janela embutida, abra em uma nova aba e tente novamente.';
    case 'auth/web-storage-unsupported':
      return 'Armazenamento local ou cookies de terceiros estão bloqueados neste navegador.';
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
      return 'Chave de configuração do Firebase inválida.';
    default:
      return code
        ? `Não foi possível concluir o login com Google (${code}).`
        : 'Não foi possível concluir o login com Google.';
  }
}

export function signInWithGoogle() {
  // Call signInWithPopup synchronously when Firebase is already initialized so
  // browsers (especially mobile Safari/Chrome and iframes) preserve the user gesture.
  if (authInstance && googleProvider) {
    return signInWithPopup(authInstance, googleProvider);
  }
  return initFirebase().then(({ auth }) => signInWithPopup(auth, googleProvider));
}

export async function signOutUser() {
  const { auth } = await initFirebase();
  return signOut(auth);
}

export async function onAuthChange(callback) {
  const { auth } = await initFirebase();
  return onAuthStateChanged(auth, callback);
}

export async function getCurrentUser() {
  const { auth } = await initFirebase();
  return auth.currentUser;
}

export async function getProfileByUid(uid) {
  const { db } = await initFirebase();
  const path = `profiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'profiles', uid));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getProfileByHandle(rawHandle) {
  const { db } = await initFirebase();
  const handle = normalizeHandle(rawHandle);
  if (!handle || handle.length < 3) return null;
  const handlePath = `handles/${handle}`;
  try {
    const handleSnap = await getDoc(doc(db, 'handles', handle));
    if (!handleSnap.exists()) return null;
    const targetUid = handleSnap.data().uid;
    return await getProfileByUid(targetUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, handlePath);
  }
}

export async function isHandleAvailable(rawHandle, myUid) {
  const { db } = await initFirebase();
  const handle = normalizeHandle(rawHandle);
  if (!/^[a-z0-9_]{3,24}$/.test(handle)) return false;
  const path = `handles/${handle}`;
  try {
    const snap = await getDoc(doc(db, 'handles', handle));
    if (!snap.exists()) return true;
    return snap.data().uid === myUid;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listPublicProfiles(maxCount = 30) {
  const { db } = await initFirebase();
  const path = 'profiles';
  try {
    const q = query(
      collection(db, 'profiles'),
      where('isPublic', '==', true),
      limit(Math.min(50, maxCount))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Ensures the signed-in user has a cloud profile, unique handle, and isolated private PII doc.
 */
export async function ensureUserProfile(user, localSummary = null) {
  const { db } = await initFirebase();
  if (!user || !user.uid) return null;

  const existing = await getProfileByUid(user.uid);
  if (existing) {
    return existing;
  }

  const defaults = buildGoogleOnboardingDefaults(user, localSummary);
  let candidateHandle = defaults.handle;
  const available = await isHandleAvailable(candidateHandle, user.uid);
  if (!available) {
    const rand = Math.floor(100 + Math.random() * 899);
    candidateHandle = `${candidateHandle.slice(0, 19)}_${rand}`.slice(0, 24);
  }

  const profileData = createDefaultProfileData({
    uid: user.uid,
    handle: candidateHandle,
    nickname: defaults.nickname,
    avatar: defaults.avatar,
    photoURL: defaults.photoURL,
    onboardingDone: false,
    title: localSummary?.profile?.title || 'Desafiante',
    favoriteGame: defaults.favoriteGame,
    isPublic: true,
    localSummary,
  });

  const profileRef = doc(db, 'profiles', user.uid);
  const handleRef = doc(db, 'handles', profileData.handle);
  const privateRef = doc(db, 'users_private', user.uid);
  const safeEmail = String(user.email || 'usuario@royalarena.local').trim().slice(0, 160);

  let privateExists = false;
  let privateCheckErrCode = null;
  try {
    const privSnap = await getDoc(privateRef);
    privateExists = privSnap.exists();
  } catch (privErr) {
    privateExists = false;
    privateCheckErrCode = privErr?.code || 'unknown';
  }

  const profilePayload = {
    ...profileData,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const handlePayload = {
    handle: profileData.handle,
    uid: user.uid,
    createdAt: serverTimestamp(),
  };
  const privateCreatePayload = {
    uid: user.uid,
    email: safeEmail,
    shareEnabled: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const privateUpdatePayload = {
    email: safeEmail,
    shareEnabled: true,
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(profileRef, profilePayload);
  batch.set(handleRef, handlePayload);
  if (privateExists) {
    batch.update(privateRef, privateUpdatePayload);
  } else {
    batch.set(privateRef, privateCreatePayload);
  }

  try {
    await batch.commit();
    return await getProfileByUid(user.uid);
  } catch (error) {
    // Inspect auth token claims (booleans/provider only — no PII)
    let tokenDiag = { refreshed: false, emailVerifiedClaim: null, signInProvider: null, hasEmailClaim: null };
    try {
      const tokenRes = await user.getIdTokenResult(true);
      tokenDiag = {
        refreshed: true,
        emailVerifiedClaim: tokenRes?.claims?.email_verified ?? null,
        signInProvider: tokenRes?.claims?.firebase?.sign_in_provider ?? null,
        hasEmailClaim: Boolean(tokenRes?.claims?.email),
      };
    } catch (tokErr) {
      tokenDiag.tokenErrCode = tokErr?.code || 'token-err';
    }

    // If the batch was denied, run the exact same strict writes in dependency order
    // (profile -> handle -> users_private) to both work around any batch-level
    // existsAfter/token-propagation quirk AND pinpoint the exact failing collection.
    const isPerm = error?.code === 'permission-denied' || String(error?.message || '').includes('Missing or insufficient permissions');
    if (isPerm) {
      let failingStep = 'profile_create';
      let failingPath = `profiles/${user.uid}`;
      let stepError = null;

      let usedLegacySchema = false;
      try {
        await setDoc(profileRef, profilePayload);
      } catch (e1) {
        stepError = e1;
        const e1Perm = e1?.code === 'permission-denied' || String(e1?.message || '').includes('Missing or insufficient permissions');
        if (e1Perm) {
          // Test the 23 required core keys (without optional photoURL/onboardingDone)
          // in case the deployed ruleset rejects those optional fields.
          const legacyPayload = { ...profilePayload };
          delete legacyPayload.photoURL;
          delete legacyPayload.onboardingDone;
          try {
            await setDoc(profileRef, legacyPayload);
            stepError = null;
            usedLegacySchema = true;
            console.warn('ensureUserProfile succeeded with 23 core keys (live rules rejected optional photoURL/onboardingDone).');
          } catch (e1Legacy) {
            stepError = e1Legacy;
          }
        }
      }

      if (!stepError) {
        failingStep = 'handle_create';
        failingPath = `handles/${profileData.handle}`;
        try {
          await setDoc(handleRef, handlePayload);
        } catch (e2) {
          // Non-fatal if profile succeeded; report clearly below
          console.error('ensureUserProfile handle_create failed:', {
            code: e2?.code || null,
            message: e2?.message || String(e2),
            handle: profileData.handle,
            tokenDiag,
          });
        }

        failingStep = 'private_write';
        failingPath = `users_private/${user.uid}`;
        try {
          if (privateExists) {
            await updateDoc(privateRef, privateUpdatePayload);
          } else {
            await setDoc(privateRef, privateCreatePayload);
          }
        } catch (e3) {
          // If private doc already existed despite the earlier getDoc check failing, retry update.
          if (!privateExists && (e3?.code === 'permission-denied' || String(e3?.message || '').includes('Missing or insufficient permissions'))) {
            try {
              await updateDoc(privateRef, privateUpdatePayload);
            } catch (e3b) {
              console.error('ensureUserProfile private_write failed:', {
                code: e3b?.code || null,
                message: e3b?.message || String(e3b),
                privateExists,
                privateCheckErrCode,
                tokenDiag,
              });
            }
          } else {
            console.error('ensureUserProfile private_write failed:', {
              code: e3?.code || null,
              message: e3?.message || String(e3),
              privateExists,
              privateCheckErrCode,
              tokenDiag,
            });
          }
        }

        // Profile creation succeeded via ordered write!
        const created = await getProfileByUid(user.uid);
        if (created) {
          if (usedLegacySchema) {
            // Preserve local Google photo & onboarding flag in memory when cloud rules omit them.
            return {
              ...created,
              photoURL: created.photoURL ?? profileData.photoURL,
              onboardingDone: created.onboardingDone ?? false,
            };
          }
          return created;
        }
      }

      const finalErr = stepError || error;
      console.error('ensureUserProfile batch failed:', {
        code: finalErr?.code || null,
        message: finalErr?.message || String(finalErr),
        failingStep,
        failingPath,
        usedLegacySchema,
        legacyAlsoDenied: failingStep === 'profile_create' && Boolean(stepError),
        handle: profileData.handle,
        handleLen: profileData.handle.length,
        nickLen: profileData.nickname.length,
        avatarLen: profileData.avatar.length,
        titleLen: profileData.title.length,
        bioLen: profileData.bio.length,
        favoriteGame: profileData.favoriteGame,
        hasPhotoURL: Boolean(profileData.photoURL),
        photoURLLen: profileData.photoURL.length,
        photoStartsHttps: profileData.photoURL ? profileData.photoURL.startsWith('https://') : null,
        photoHasSpace: profileData.photoURL ? profileData.photoURL.includes(' ') : null,
        achLen: profileData.achievements.length,
        ach0Len: profileData.achievements.length ? String(profileData.achievements[0]).length : 0,
        masteredLen: profileData.masteredSkills.length,
        scalarNums: {
          xp: profileData.xp,
          gamesPlayed: profileData.gamesPlayed,
          gamesWon: profileData.gamesWon,
          optimalMoves: profileData.optimalMoves,
          puzzlesSolved: profileData.puzzlesSolved,
          learnedCount: profileData.learnedCount,
        },
        pokerStats: profileData.pokerStats,
        chessStats: profileData.chessStats,
        checkersStats: profileData.checkersStats,
        ludoStats: profileData.ludoStats,
        poolStats: profileData.poolStats,
        privateExists,
        privateCheckErrCode,
        tokenDiag,
        profileKeys: Object.keys(profilePayload),
        emailLen: safeEmail.length,
      });
      handleFirestoreError(finalErr, OperationType.CREATE, failingPath);
    }

    console.error('ensureUserProfile batch failed:', {
      code: error?.code || null,
      message: error?.message || String(error),
      handle: profileData.handle,
      privateExists,
      privateCheckErrCode,
      tokenDiag,
    });
    handleFirestoreError(error, OperationType.CREATE, `profiles/${user.uid}`);
  }
}

export async function updateProfileIdentity(uid, oldHandle, updates) {
  const { db } = await initFirebase();
  const nextHandle = normalizeHandle(updates.handle);
  const changedHandle = nextHandle && nextHandle !== oldHandle;

  if (changedHandle) {
    const ok = await isHandleAvailable(nextHandle, uid);
    if (!ok) {
      throw new Error('Este @handle já está em uso por outro jogador. Escolha outro.');
    }
  }

  const payload = {
    handle: nextHandle || oldHandle,
    nickname: String(updates.nickname).trim().slice(0, 32),
    avatar: String(updates.avatar).trim().slice(0, 12),
    title: String(updates.title).trim().slice(0, 36),
    bio: String(updates.bio || '').trim().slice(0, 220),
    favoriteGame: updates.favoriteGame,
    isPublic: Boolean(updates.isPublic),
    updatedAt: serverTimestamp(),
  };

  if (updates.photoURL !== undefined) {
    payload.photoURL = sanitizePhotoUrl(updates.photoURL);
  }
  if (updates.onboardingDone !== undefined) {
    payload.onboardingDone = Boolean(updates.onboardingDone);
  }

  const batch = writeBatch(db);
  const profileRef = doc(db, 'profiles', uid);
  batch.update(profileRef, payload);

  if (changedHandle) {
    batch.set(doc(db, 'handles', nextHandle), {
      handle: nextHandle,
      uid,
      createdAt: serverTimestamp(),
    });
    if (oldHandle) {
      batch.delete(doc(db, 'handles', oldHandle));
    }
  }

  try {
    await batch.commit();
    return await getProfileByUid(uid);
  } catch (error) {
    const isPerm = error?.code === 'permission-denied' || String(error?.message || '').includes('Missing or insufficient permissions');
    const hasOptionalFields = 'photoURL' in payload || 'onboardingDone' in payload;
    if (isPerm && hasOptionalFields) {
      // Retry without optional photoURL/onboardingDone for compatibility with legacy rulesets.
      const legacyPayload = { ...payload };
      delete legacyPayload.photoURL;
      delete legacyPayload.onboardingDone;
      const legacyBatch = writeBatch(db);
      legacyBatch.update(profileRef, legacyPayload);
      if (changedHandle) {
        legacyBatch.set(doc(db, 'handles', nextHandle), {
          handle: nextHandle,
          uid,
          createdAt: serverTimestamp(),
        });
        if (oldHandle) {
          legacyBatch.delete(doc(db, 'handles', oldHandle));
        }
      }
      try {
        await legacyBatch.commit();
        const updated = await getProfileByUid(uid);
        if (updated) {
          return {
            ...updated,
            photoURL: payload.photoURL !== undefined ? payload.photoURL : (updated.photoURL || ''),
            onboardingDone: payload.onboardingDone !== undefined ? payload.onboardingDone : (updated.onboardingDone ?? true),
          };
        }
      } catch (legacyErr) {
        handleFirestoreError(legacyErr, OperationType.UPDATE, `profiles/${uid}`);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${uid}`);
  }
}

export async function updateProfileStats(uid, patch) {
  const { db } = await initFirebase();
  const path = `profiles/${uid}`;
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
    return await getProfileByUid(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleMasteredSkill(profile, skillId, learnings = []) {
  const uid = profile.uid;
  const current = new Set(Array.isArray(profile.masteredSkills) ? profile.masteredSkills : []);
  let xpDelta = 0;
  if (current.has(skillId)) {
    current.delete(skillId);
  } else if (current.size < 40) {
    current.add(skillId);
    xpDelta = 45;
  }
  const nextSkills = Array.from(current);
  const dominatedNotes = learnings.filter((l) => l.mastery === 'DOMINADO').length;
  return await updateProfileStats(uid, {
    masteredSkills: nextSkills,
    learnedCount: nextSkills.length + dominatedNotes,
    xp: (Number(profile.xp) || 0) + xpDelta,
  });
}

export async function listLearnings(profileId, isOwner = false) {
  const { db } = await initFirebase();
  const path = `profiles/${profileId}/learnings`;
  try {
    const q = isOwner
      ? query(collection(db, 'profiles', profileId, 'learnings'), where('uid', '==', profileId), limit(50))
      : query(collection(db, 'profiles', profileId, 'learnings'), where('isPublic', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addLearningEntry(profile, payload) {
  const { db } = await initFirebase();
  const path = `profiles/${profile.uid}/learnings`;
  try {
    const docRef = await addDoc(collection(db, 'profiles', profile.uid, 'learnings'), {
      uid: profile.uid,
      game: payload.game,
      topic: payload.topic,
      note: payload.note,
      mastery: payload.mastery,
      isPublic: Boolean(payload.isPublic),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const bonusXp = payload.mastery === 'DOMINADO' ? 50 : 25;
    await updateProfileStats(profile.uid, {
      xp: (Number(profile.xp) || 0) + bonusXp,
      learnedCount: (Number(profile.learnedCount) || 0) + 1,
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLearningMastery(uid, learningId, mastery) {
  const { db } = await initFirebase();
  const path = `profiles/${uid}/learnings/${learningId}`;
  try {
    await updateDoc(doc(db, 'profiles', uid, 'learnings', learningId), {
      mastery,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLearningEntry(uid, learningId) {
  const { db } = await initFirebase();
  const path = `profiles/${uid}/learnings/${learningId}`;
  try {
    await deleteDoc(doc(db, 'profiles', uid, 'learnings', learningId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listSessions(profileId, isOwner = false) {
  const { db } = await initFirebase();
  const path = `profiles/${profileId}/sessions`;
  try {
    const q = isOwner
      ? query(collection(db, 'profiles', profileId, 'sessions'), where('uid', '==', profileId), limit(40))
      : query(collection(db, 'profiles', profileId, 'sessions'), where('isPublic', '==', true), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function logPerformanceSession(profile, sessionData) {
  const { db } = await initFirebase();
  const path = `profiles/${profile.uid}/sessions`;
  const accuracy = Math.min(100, Math.max(0, Math.round(Number(sessionData.accuracyPct) || 75)));
  const xpEarned = Math.min(5000, Math.max(10, Math.round(Number(sessionData.xpEarned) || 40)));
  const isWin = sessionData.result === 'WIN';

  try {
    await addDoc(collection(db, 'profiles', profile.uid, 'sessions'), {
      uid: profile.uid,
      game: sessionData.game,
      mode: String(sessionData.mode || 'Treino').trim().slice(0, 40),
      result: sessionData.result,
      accuracyPct: accuracy,
      xpEarned,
      summary: String(sessionData.summary || 'Sessão registrada').trim().slice(0, 160),
      isPublic: Boolean(profile.isPublic),
      createdAt: serverTimestamp(),
    });

    const statsKeyMap = {
      POKER: 'pokerStats',
      CHESS: 'chessStats',
      CHECKERS: 'checkersStats',
      LUDO: 'ludoStats',
      POOL: 'poolStats',
    };
    const key = statsKeyMap[sessionData.game];
    const nextStats = { ...(profile[key] || {}) };
    if (key === 'pokerStats') {
      nextStats.hands = (nextStats.hands || 0) + 1;
      if (isWin) nextStats.wins = (nextStats.wins || 0) + 1;
    } else {
      nextStats.matches = (nextStats.matches || 0) + 1;
      if (isWin) nextStats.wins = (nextStats.wins || 0) + 1;
    }

    return await updateProfileStats(profile.uid, {
      xp: (Number(profile.xp) || 0) + xpEarned,
      gamesPlayed: (Number(profile.gamesPlayed) || 0) + 1,
      gamesWon: (Number(profile.gamesWon) || 0) + (isWin ? 1 : 0),
      [key]: nextStats,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listFriends(uid) {
  const { db } = await initFirebase();
  const path = `profiles/${uid}/friends`;
  try {
    const q = query(collection(db, 'profiles', uid, 'friends'), where('uid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function followFriend(myUid, friendProfile) {
  const { db } = await initFirebase();
  const path = `profiles/${myUid}/friends/${friendProfile.uid}`;
  try {
    await setDoc(doc(db, 'profiles', myUid, 'friends', friendProfile.uid), {
      uid: myUid,
      friendUid: friendProfile.uid,
      friendHandle: friendProfile.handle,
      friendNickname: friendProfile.nickname,
      friendAvatar: friendProfile.avatar,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function unfollowFriend(myUid, friendUid) {
  const { db } = await initFirebase();
  const path = `profiles/${myUid}/friends/${friendUid}`;
  try {
    await deleteDoc(doc(db, 'profiles', myUid, 'friends', friendUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function queueArenaEventLocally(eventPayload) {
  try {
    const existing = JSON.parse(localStorage.getItem(PENDING_QUEUE_KEY) || '[]');
    if (!Array.isArray(existing)) return;
    existing.push({ ...eventPayload, ts: Date.now() });
    localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(existing.slice(-60)));
  } catch {
    // Ignore storage quota issues
  }
}

export async function flushQueuedEventsToCloud(uid) {
  let queue = [];
  try {
    queue = JSON.parse(localStorage.getItem(PENDING_QUEUE_KEY) || '[]');
  } catch {
    queue = [];
  }
  if (!Array.isArray(queue) || queue.length === 0) return null;

  let profile = await getProfileByUid(uid);
  if (!profile) return null;

  const sessionsToAdd = [];
  let working = { ...profile };

  for (const ev of queue) {
    const res = applyArenaEventToProfile(working, ev);
    if (res) {
      working = { ...working, ...res.nextProfilePatch };
      if (res.sessionEntry) sessionsToAdd.push(res.sessionEntry);
    }
  }

  // Clear queue before network write to avoid duplicates
  try {
    localStorage.setItem(PENDING_QUEUE_KEY, '[]');
  } catch {
    // ignore
  }

  const updated = await updateProfileStats(uid, {
    xp: working.xp,
    gamesPlayed: working.gamesPlayed,
    gamesWon: working.gamesWon,
    optimalMoves: working.optimalMoves,
    puzzlesSolved: working.puzzlesSolved,
    pokerStats: working.pokerStats,
    chessStats: working.chessStats,
    checkersStats: working.checkersStats,
    ludoStats: working.ludoStats,
    poolStats: working.poolStats,
    achievements: working.achievements,
  });

  const { db } = await initFirebase();
  for (const s of sessionsToAdd.slice(-8)) {
    try {
      await addDoc(collection(db, 'profiles', uid, 'sessions'), {
        uid,
        game: s.game,
        mode: s.mode,
        result: s.result,
        accuracyPct: s.accuracyPct,
        xpEarned: s.xpEarned,
        summary: s.summary,
        isPublic: Boolean(working.isPublic),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `profiles/${uid}/sessions`);
    }
  }

  return updated;
}

export async function syncLocalSummaryIntoCloud(profile, localSummary) {
  if (!profile || !localSummary?.profile) return profile;
  const lp = localSummary.profile;
  const localAch = Array.isArray(localSummary.achievements)
    ? localSummary.achievements.filter((a) => a.unlocked).map((a) => a.code)
    : [];
  const mergedAch = Array.from(new Set([...(profile.achievements || []), ...localAch])).slice(0, 30);

  const ludo = {
    matches: Math.max(profile.ludoStats?.matches || 0, lp.ludoMatches || 0),
    wins: Math.max(profile.ludoStats?.wins || 0, lp.ludoWins || 0),
    captures: Math.max(profile.ludoStats?.captures || 0, lp.ludoCaptures || 0),
    cupsWon: Math.max(profile.ludoStats?.cupsWon || 0, lp.ludoCupsWon || 0),
  };
  const pool = {
    matches: Math.max(profile.poolStats?.matches || 0, lp.poolMatches || 0),
    wins: Math.max(profile.poolStats?.wins || 0, lp.poolWins || 0),
    potted: Math.max(profile.poolStats?.potted || 0, lp.poolPotted || 0),
    bestRun: Math.max(profile.poolStats?.bestRun || 0, lp.poolBestRun || 0),
  };
  const poker = {
    ...(profile.pokerStats || { hands: 0, wins: 0, optimal: 0, mistakes: 0, blunders: 0, bossRushBest: 0 }),
    bossRushBest: Math.max(profile.pokerStats?.bossRushBest || 0, lp.bossRushPokerBest || 0),
  };
  const chess = {
    ...(profile.chessStats || { matches: 0, wins: 0, brilliants: 0, puzzleRushBest: 0, bossRushBest: 0 }),
    puzzleRushBest: Math.max(profile.chessStats?.puzzleRushBest || 0, lp.puzzleRushBest || 0),
    bossRushBest: Math.max(profile.chessStats?.bossRushBest || 0, lp.bossRushChessBest || 0),
  };
  const checkers = {
    ...(profile.checkersStats || { matches: 0, wins: 0, brilliants: 0, bossRushBest: 0 }),
    bossRushBest: Math.max(profile.checkersStats?.bossRushBest || 0, lp.bossRushCheckersBest || 0),
  };

  return await updateProfileStats(profile.uid, {
    xp: Math.max(profile.xp || 0, lp.xp || 0),
    gamesPlayed: Math.max(profile.gamesPlayed || 0, ludo.matches + pool.matches + (poker.hands || 0) + (chess.matches || 0) + (checkers.matches || 0)),
    gamesWon: Math.max(profile.gamesWon || 0, ludo.wins + pool.wins + (poker.wins || 0) + (chess.wins || 0) + (checkers.wins || 0)),
    pokerStats: poker,
    chessStats: chess,
    checkersStats: checkers,
    ludoStats: ludo,
    poolStats: pool,
    achievements: mergedAch,
  });
}
