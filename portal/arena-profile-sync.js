import {
  initFirebase,
  onAuthChange,
  getProfileByUid,
  queueArenaEventLocally,
  flushQueuedEventsToCloud,
} from '/portal/firebase-client.js';
import { setActivePlayerIdentity } from '/portal/friends-room-kit.js';

let signedInUid = null;
let flushTimer = null;

function scheduleCloudFlush() {
  if (!signedInUid) return;
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(async () => {
    flushTimer = null;
    if (!signedInUid) return;
    try {
      await flushQueuedEventsToCloud(signedInUid);
    } catch {
      // Errors are logged via handleFirestoreError; keep gameplay uninterrupted
    }
  }, 1800);
}

// Intercept POST /api/arena/event cleanly so all 5 games sync to the signed-in user's cloud profile
if (typeof window !== 'undefined' && typeof window.fetch === 'function' && !window.__royalArenaSyncInstalled) {
  window.__royalArenaSyncInstalled = true;
  const originalFetch = window.fetch.bind(window);

  window.fetch = async function syncedFetch(input, init) {
    try {
      const url = typeof input === 'string' ? input : input?.url || '';
      const method = String(init?.method || (typeof input !== 'string' ? input?.method : 'GET') || 'GET').toUpperCase();
      if (method === 'POST' && url.includes('/api/arena/event') && typeof init?.body === 'string') {
        const parsed = JSON.parse(init.body);
        if (parsed && parsed.type) {
          queueArenaEventLocally({ type: parsed.type, value: parsed.value });
          scheduleCloudFlush();
        }
      }
    } catch {
      // Never break native fetch
    }
    return originalFetch(input, init);
  };

  initFirebase()
    .then(() =>
      onAuthChange(async (user) => {
        signedInUid = user?.uid || null;
        if (signedInUid) {
          scheduleCloudFlush();
          try {
            const prof = await getProfileByUid(signedInUid);
            if (prof) {
              setActivePlayerIdentity(prof);
            } else if (user.displayName) {
              setActivePlayerIdentity({ uid: signedInUid, nickname: user.displayName, avatar: '🦊', photoURL: user.photoURL || '', handle: '' });
            }
          } catch {
            if (user.displayName) {
              setActivePlayerIdentity({ uid: signedInUid, nickname: user.displayName, avatar: '🦊', photoURL: user.photoURL || '', handle: '' });
            }
          }
        }
      })
    )
    .catch(() => {
      // Graceful offline fallback if Firebase config is unavailable
    });
}
