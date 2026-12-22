// Camada de dados.
// - Dados (treinos, sessões, refeições, medidas, perfil): Firestore, em users/{uid}/...
//   com cache offline (funciona sem internet e sincroniza depois).
// - Vídeos e fotos: ficam só no aparelho (IndexedDB local).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider, getToken } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, collection, getDoc, getDocs, getDocFromCache, getDocsFromCache, setDoc, deleteDoc, writeBatch,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { firebaseConfig, appCheckSiteKey } from './firebase-config.js';

export const app = initializeApp(firebaseConfig);

// App Check (Fraud Defense / reCAPTCHA Enterprise): prova para o Firebase que as requisições vêm do app de verdade (bloqueia robôs/scripts).
// Em localhost usa um "token de depuração": ele aparece no console do navegador e precisa ser
// cadastrado em Firebase → App Check → Apps → ⋮ → Gerenciar tokens de depuração.
// O login e o Firestore esperam esta prova. Sem internet o reCAPTCHA nunca responde e o app ficaria em branco,
// então aqui ele desiste: o SDK segue com os dados do aparelho e pede a prova de novo quando a conexão volta.
let recaptchaDown = false; // o script falhou e ainda não há nova tentativa em andamento
const recaptchaWaiters = new Set();
class OfflineSafeProvider extends ReCaptchaEnterpriseProvider {
  async getToken(...args) {
    if (!navigator.onLine || recaptchaDown) throw new Error('sem internet');
    let timer, stop;
    const giveUp = new Promise((_, no) => {
      stop = () => no(new Error('reCAPTCHA não respondeu'));
      recaptchaWaiters.add(stop); // falhou: desiste na hora
      timer = setTimeout(stop, 15_000); // rede muda: não espera para sempre
    });
    try { return await Promise.race([super.getToken(...args), giveUp]); } finally { clearTimeout(timer); recaptchaWaiters.delete(stop); }
  }
}
let appCheck = null;
if (appCheckSiteKey) {
  if (['localhost', '127.0.0.1'].includes(location.hostname)) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  try {
    appCheck = initializeAppCheck(app, { provider: new OfflineSafeProvider(appCheckSiteKey), isTokenAutoRefreshEnabled: true });
    retryRecaptcha();
  } catch (err) {
    console.warn('App Check não iniciado:', err);
  }
}
// Se o app abrir sem internet, o script do reCAPTCHA falha e o SDK não tenta de novo: o Firestore ficaria esperando a prova
// para sempre e nada seria enviado quando a conexão voltasse. Aqui o script é carregado de novo e o SDK é avisado.
function retryRecaptcha() {
  const first = document.querySelector('script[src^="https://www.google.com/recaptcha/enterprise.js"]');
  if (!first) return;
  const failed = () => { recaptchaDown = true; recaptchaWaiters.forEach((stop) => stop()); };
  let busy = false;
  const retry = () => {
    if (busy) return;
    if (!navigator.onLine) return window.addEventListener('online', retry, { once: true });
    busy = true; recaptchaDown = false;
    const s = document.createElement('script');
    s.src = first.src;
    s.onload = () => first.dispatchEvent(new Event('load'));
    s.onerror = () => { failed(); busy = false; s.remove(); setTimeout(retry, 10_000); };
    document.head.appendChild(s);
  };
  first.addEventListener('error', () => {
    failed();
    window.addEventListener('online', retry, { once: true });
    if (navigator.onLine) setTimeout(retry, 10_000);
  }, { once: true });
}
/** Prova do App Check para as funções /api (elas leem o Firestore em nome do usuário). null se não houver. */
export const appCheckToken = () => (appCheck ? getToken(appCheck).then((t) => t.token).catch(() => null) : Promise.resolve(null));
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

/* Leitura rápida: depois da 1ª busca no servidor (nesta abertura do app), as telas leem do cache do
   aparelho na hora e o app atualiza o cache em segundo plano (no máx. a cada 30 s por caminho).
   Assim trocar de painel não espera a internet. Escritas já atualizam o cache imediatamente. */
const fetchedAt = new Map(); // caminho → última busca no servidor
const REFRESH_MS = 30_000;
function refreshInBackground(path, fetcher) {
  if (Date.now() - (fetchedAt.get(path) || 0) < REFRESH_MS) return;
  fetchedAt.set(path, Date.now());
  fetcher().catch(() => fetchedAt.delete(path));
}
/** Pede ao servidor, mas não fica preso: sem internet, ou se demorar, usa o que está no aparelho (se houver). */
export async function serverOrCache(server, cache, ms = 2500) {
  const saved = async () => {
    const s = await cache().catch(() => null);
    return s && (s.docs ? !s.empty : s.exists()) ? s : null;
  };
  if (!navigator.onLine) return (await saved()) || server();
  const live = server();
  live.catch(() => {});
  const first = await Promise.race([live, new Promise((ok) => setTimeout(ok, ms, null))]);
  return first || (await saved()) || live;
}
const parentPath = (path) => path.split('/').slice(0, -1).join('/');
const MISSING = { exists: () => false, data: () => undefined };
async function readDoc(r) {
  const parentKnown = fetchedAt.has(parentPath(r.path)); // a coleção inteira já veio do servidor
  if (fetchedAt.has(r.path) || parentKnown) {
    try {
      const snap = await getDocFromCache(r);
      refreshInBackground(r.path, () => getDoc(r));
      return snap;
    } catch {
      // Coleção já carregada e o documento não está nela: ele não existe.
      if (parentKnown && !fetchedAt.has(r.path)) return MISSING;
    }
  }
  let snap;
  try {
    snap = await serverOrCache(() => getDoc(r), () => getDocFromCache(r));
  } catch (err) {
    // Sem internet, o SDK dá erro para documento que não existe. Com a coleção no aparelho, é só isso mesmo.
    if (err?.code === 'unavailable' && parentKnown) return MISSING;
    throw err;
  }
  fetchedAt.set(r.path, Date.now());
  return snap;
}
async function readDocs(c) {
  if (fetchedAt.has(c.path)) {
    try {
      const snap = await getDocsFromCache(c);
      refreshInBackground(c.path, () => getDocs(c));
      return snap;
    } catch { /* cache indisponível: busca no servidor */ }
  }
  const snap = await serverOrCache(() => getDocs(c), () => getDocsFromCache(c));
  fetchedAt.set(c.path, Date.now());
  return snap;
}

export const db = {
  async get(store, id) {
    const snap = await readDoc(ref(store, id));
    if (!snap.exists()) return undefined;
    return isProfile(store, id) ? { ...snap.data(), id: 'profile' } : snap.data();
  },
  async all(store) {
    const snap = await readDocs(col(store));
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
  /** Pré-carrega (em segundo plano) os dados do dono atual, para as telas abrirem na hora. */
  warm() {
    const uid = ownerUid;
    const profileRef = doc(fs, 'users', uid);
    if (!fetchedAt.has(profileRef.path)) {
      fetchedAt.set(profileRef.path, Date.now());
      getDoc(profileRef).catch(() => fetchedAt.delete(profileRef.path));
    }
    for (const store of STORES) {
      const c = collection(fs, 'users', uid, store);
      if (!fetchedAt.has(c.path)) {
        fetchedAt.set(c.path, Date.now());
        getDocs(c).catch(() => fetchedAt.delete(c.path));
      }
    }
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
    tx.onabort = () => reject(tx.error || new Error('Gravação cancelada')); // ex.: sem espaço no aparelho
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
