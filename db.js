// Camada de dados.
// - Dados (treinos, sessões, refeições, medidas, perfil): Firestore, em users/{uid}/...
//   com cache offline (funciona sem internet e sincroniza depois).
// - Vídeos e fotos: ficam só no aparelho (IndexedDB local).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, collection, getDoc, getDocs, setDoc, deleteDoc, writeBatch,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { firebaseConfig, appCheckSiteKey } from './firebase-config.js';

export const app = initializeApp(firebaseConfig);

// App Check (Fraud Defense / reCAPTCHA Enterprise): prova para o Firebase que as requisições vêm do app de verdade (bloqueia robôs/scripts).
// Em localhost usa um "token de depuração": ele aparece no console do navegador e precisa ser
// cadastrado em Firebase → App Check → Apps → ⋮ → Gerenciar tokens de depuração.
if (appCheckSiteKey) {
  if (['localhost', '127.0.0.1'].includes(location.hostname)) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  try {
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey), isTokenAutoRefreshEnabled: true });
  } catch (err) {
    console.warn('App Check não iniciado:', err);
  }
}
export const auth = getAuth(app);
export const fs = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

export const STORES = ['kv', 'workouts', 'sessions', 'meals', 'weights'];

// "Dono" dos dados exibidos: o próprio usuário, ou um aluno quando o personal está vendo o aluno.
let ownerUid = null;
export const setDataOwner = (uid) => { ownerUid = uid; };
export const dataOwner = () => ownerUid;

const isProfile = (store, id) => store === 'kv' && id === 'profile';
const ref = (store, id) => (isProfile(store, id) ? doc(fs, 'users', ownerUid) : doc(fs, 'users', ownerUid, store, String(id)));
const col = (store) => collection(fs, 'users', ownerUid, store);
// Firestore não aceita `undefined`; JSON remove esses campos.
const clean = (v) => JSON.parse(JSON.stringify(v));

let onWriteError = (err) => console.error(err);
export const setWriteErrorHandler = (fn) => { onWriteError = fn; };

// Escritas não esperam o servidor: o cache local é atualizado na hora (funciona offline)
// e o Firestore envia quando houver conexão.
const fire = (p) => { p.catch((err) => onWriteError(err)); return Promise.resolve(); };

export const db = {
  async get(store, id) {
    const snap = await getDoc(ref(store, id));
    if (!snap.exists()) return undefined;
    return isProfile(store, id) ? { ...snap.data(), id: 'profile' } : snap.data();
  },
  async all(store) {
    const snap = await getDocs(col(store));
    return snap.docs.map((d) => d.data());
  },
  put(store, value) {
    if (isProfile(store, value.id)) {
      // Campos de controle (papel, tenant) nunca são alterados pelo perfil.
      const { id, role, tenantId, inviteCode, email, uid, createdAt, ...rest } = value;
      return fire(setDoc(ref(store, 'profile'), clean(rest), { merge: true }));
    }
    return fire(setDoc(ref(store, value.id), clean(value)));
  },
  del(store, id) {
    return fire(deleteDoc(ref(store, id)));
  },
  async clear(store) {
    const snap = await getDocs(col(store));
    const batch = writeBatch(fs);
    snap.docs.forEach((d) => batch.delete(d.ref));
    return fire(batch.commit());
  },
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- mídia local (vídeos/fotos) ---------- */
let localPromise;
function localDb() {
  if (!localPromise) {
    localPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('appfit', 1);
      req.onupgradeneeded = () => {
        for (const s of ['kv', 'workouts', 'sessions', 'meals', 'weights', 'blobs']) {
          if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return localPromise;
}
async function local(mode, fn) {
  const d = await localDb();
  return new Promise((resolve, reject) => {
    const tx = d.transaction('blobs', mode);
    const req = fn(tx.objectStore('blobs'));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
  });
}
export async function saveBlob(blob) {
  const id = uid();
  await local('readwrite', (s) => s.put({ id, blob, type: blob.type }));
  return id;
}
export async function blobUrl(id) {
  if (!id) return null;
  const rec = await local('readonly', (s) => s.get(id));
  return rec ? URL.createObjectURL(rec.blob) : null;
}
export async function getBlob(id) {
  const rec = id ? await local('readonly', (s) => s.get(id)) : null;
  return rec?.blob || null;
}
export const delBlob =(id) => (id ? local('readwrite', (s) => s.delete(id)) : Promise.resolve());
