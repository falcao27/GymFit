// Contas (Firebase Authentication) e multitenant (personal → alunos).
//
// Modelo no Firestore:
//   tenants/{tenantId}        { name, ownerUid, inviteCode }        — o "negócio" do personal
//   inviteCodes/{CODE}        { tenantId, tenantName }               — convite para alunos
//   users/{uid}               { name, email, role: 'personal'|'aluno', tenantId, ...perfil }
//   users/{uid}/{workouts|sessions|meals|weights|kv}/{id}            — dados de cada pessoa
// O personal lê/escreve os dados dos alunos do mesmo tenant (ver firestore.rules).
import { auth, fs, serverOrCache } from './db.js';
import {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signInWithPopup,
  GoogleAuthProvider, sendPasswordResetEmail, sendEmailVerification, updateProfile, signOut,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  doc, collection, getDoc, getDocs, getDocFromCache, getDocsFromCache, setDoc, updateDoc, writeBatch, query, where, serverTimestamp,
  terminate, clearIndexedDbPersistence, waitForPendingWrites,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

export const watchAuth = (cb) => onAuthStateChanged(auth, cb);
export const currentAuth = () => auth;
export const login = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const loginGoogle = () => signInWithPopup(auth, new GoogleAuthProvider());
export const resetPassword = (email) => sendPasswordResetEmail(auth, email);
/** Sai da conta e apaga o cache offline do Firestore neste aparelho (outra pessoa não vê dados antigos).
 *  Se houver alterações ainda não enviadas (offline), mantém o cache para não perder nada. */
export async function logout() {
  const synced = await Promise.race([
    waitForPendingWrites(fs).then(() => true).catch(() => false),
    new Promise((r) => setTimeout(() => r(false), 4000)),
  ]);
  await signOut(auth);
  if (synced) {
    try { await terminate(fs); await clearIndexedDbPersistence(fs); } catch { /* outra aba aberta: segue */ }
  }
  location.reload();
}

export async function signup({ name, email, password }) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(cred.user, { displayName: name });
  sendEmailVerification(cred.user).catch(() => {});
  return cred.user;
}

export async function loadMe(uid) {
  const me = doc(fs, 'users', uid);
  const snap = await serverOrCache(() => getDoc(me), () => getDocFromCache(me));
  return snap.exists() ? snap.data() : null;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem 0/O/1/I para não confundir
// 8 caracteres (≈ 1 trilhão de combinações) dificulta adivinhar convites. Códigos antigos de 6 continuam valendo.
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
export const normalizeCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Cria o tenant do personal + código de convite + documento do usuário (tudo ou nada). */
export async function createPersonal(user, name, businessName) {
  for (let attempt = 0; ; attempt++) {
    const tenantRef = doc(collection(fs, 'tenants'));
    const code = newCode();
    const batch = writeBatch(fs);
    batch.set(tenantRef, { name: businessName, ownerUid: user.uid, inviteCode: code, createdAt: serverTimestamp() });
    batch.set(doc(fs, 'inviteCodes', code), { tenantId: tenantRef.id, tenantName: businessName });
    batch.set(doc(fs, 'users', user.uid), {
      uid: user.uid, name, email: user.email, role: 'personal',
      tenantId: tenantRef.id, tenantName: businessName, createdAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      return;
    } catch (err) {
      if (attempt >= 4) throw err; // provável colisão de código: tenta outro
    }
  }
}

export async function lookupCode(code) {
  code = normalizeCode(code);
  if (code.length < 6 || code.length > 10) return null;
  const snap = await getDoc(doc(fs, 'inviteCodes', code));
  return snap.exists() ? { code, ...snap.data() } : null;
}

/** Aluno: pode criar a conta com ou sem código (e entrar no personal depois). */
export async function createAluno(user, name, code) {
  const inv = code ? await lookupCode(code) : null;
  if (code && !inv) throw Object.assign(new Error('Código de convite inválido.'), { code: 'app/invalid-invite' });
  await setDoc(doc(fs, 'users', user.uid), {
    uid: user.uid, name, email: user.email, role: 'aluno',
    tenantId: inv?.tenantId ?? null, inviteCode: inv?.code ?? null, tenantName: inv?.tenantName ?? null,
    createdAt: serverTimestamp(),
  });
  return inv;
}

export async function joinTenant(uid, code) {
  const inv = await lookupCode(code);
  if (!inv) throw Object.assign(new Error('Código de convite inválido.'), { code: 'app/invalid-invite' });
  await updateDoc(doc(fs, 'users', uid), { tenantId: inv.tenantId, inviteCode: inv.code, tenantName: inv.tenantName });
  return inv;
}

export const leaveTenant = (uid) => updateDoc(doc(fs, 'users', uid), { tenantId: null, inviteCode: null, tenantName: null });

export async function listAlunos(tenantId) {
  const q = query(collection(fs, 'users'), where('tenantId', '==', tenantId), where('role', '==', 'aluno'));
  const snap = await serverOrCache(() => getDocs(q), () => getDocsFromCache(q));
  // Sem internet e sem lista guardada: não é o mesmo que não ter alunos.
  if (snap.empty && snap.metadata.fromCache) throw Object.assign(new Error('offline'), { code: 'unavailable' });
  return snap.docs.map((d) => d.data()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

/** Personal remove o aluno do seu tenant (os dados do aluno continuam com ele). */
export const removeAluno = (alunoUid) => updateDoc(doc(fs, 'users', alunoUid), { tenantId: null, inviteCode: null, tenantName: null });

/** Gera um novo código (o antigo deixa de funcionar para novos alunos). */
export async function regenerateCode(me) {
  for (let attempt = 0; ; attempt++) {
    const code = newCode();
    const batch = writeBatch(fs);
    const tenant = await getDoc(doc(fs, 'tenants', me.tenantId));
    const old = tenant.data()?.inviteCode;
    if (old) batch.delete(doc(fs, 'inviteCodes', old));
    batch.set(doc(fs, 'inviteCodes', code), { tenantId: me.tenantId, tenantName: tenant.data()?.name || '' });
    batch.update(doc(fs, 'tenants', me.tenantId), { inviteCode: code });
    try { await batch.commit(); return code; } catch (err) { if (attempt >= 4) throw err; }
  }
}

export async function getTenant(tenantId) {
  if (!tenantId) return null;
  const ref = doc(fs, 'tenants', tenantId);
  const snap = await serverOrCache(() => getDoc(ref), () => getDocFromCache(ref));
  return snap.exists() ? { id: tenantId, ...snap.data() } : null;
}

export function authMessage(err) {
  const map = {
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/wrong-password': 'E-mail ou senha incorretos.',
    'auth/user-not-found': 'E-mail ou senha incorretos.',
    'auth/invalid-email': 'E-mail inválido.',
    'auth/email-already-in-use': 'Já existe uma conta com este e-mail. Tente entrar.',
    'auth/weak-password': 'A senha precisa ter pelo menos 8 caracteres.',
    'auth/password-does-not-meet-requirements': 'A senha não atende aos requisitos: use pelo menos 8 caracteres.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.',
    'auth/network-request-failed': 'Sem conexão com a internet.',
    'auth/popup-closed-by-user': 'Login com Google cancelado.',
    'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Permita pop-ups e tente de novo.',
    'auth/unauthorized-domain': 'Este domínio não está autorizado no Firebase (Authentication → Settings → Authorized domains).',
    'app/invalid-invite': 'Código de convite inválido.',
    unavailable: 'Sem internet. Conecte-se uma vez para carregar seus dados neste aparelho.',
    'permission-denied': 'Sem permissão para esta ação.',
  };
  return map[err?.code] || err?.message || 'Algo deu errado. Tente novamente.';
}
