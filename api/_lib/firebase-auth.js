// Utilitários das funções da Vercel (arquivos em _lib não viram rotas).
import { createRemoteJWKSet, jwtVerify } from 'jose';

const GOOGLE_KEYS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

/** Valida o token do Firebase Authentication enviado em "Authorization: Bearer ...". Retorna o uid ou null. */
export async function verifyUser(req) {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!projectId || !token) return null;
  try {
    const { payload } = await jwtVerify(token, GOOGLE_KEYS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });
    return payload.sub || null;
  } catch {
    return null;
  }
}

/** Limite simples por usuário (por instância da função). */
export function rateLimiter(maxPerHour) {
  const hits = new Map();
  return (uid) => {
    const now = Date.now();
    const list = (hits.get(uid) || []).filter((t) => now - t < 3600_000);
    if (list.length >= maxPerHour) return false;
    list.push(now);
    hits.set(uid, list);
    return true;
  };
}

/** Nomes das variáveis de ambiente que faltam (só os nomes, nunca os valores). */
export function configMissing() {
  return ['ANTHROPIC_API_KEY', 'FIREBASE_PROJECT_ID'].filter((k) => !String(process.env[k] || '').trim());
}
export const configMessage = (missing) =>
  `Servidor sem configuração: falta ${missing.join(' e ')} nas variáveis de ambiente da Vercel (depois de criar, faça Redeploy).`;

/**
 * Só libera a IA para quem tem cadastro no app E está vinculado a um personal (tenant).
 * Lê o próprio documento do usuário pela API REST do Firestore usando o token dele
 * (as regras de segurança valem normalmente; não precisa de credencial de administrador).
 * Para liberar a IA para qualquer conta, defina AI_OPEN_TO_ALL=1 na Vercel.
 */
export async function canUseAI(uid, req) {
  if (process.env.AI_OPEN_TO_ALL === '1') return true;
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  try {
    const r = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/users/${encodeURIComponent(uid)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!r.ok) return false;
    const f = (await r.json()).fields || {};
    const role = f.role?.stringValue;
    const tenantId = f.tenantId?.stringValue;
    return !!tenantId && (role === 'personal' || role === 'aluno');
  } catch {
    return false;
  }
}
