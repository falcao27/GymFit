// Quem pode usar a IA e quanto. Tudo fica no Firestore, então vale para todas as instâncias da função.
//   aiAccess/{tenantId}                       criado por você no Console do Firebase = personal liberado
//                                             (campos opcionais: active: false suspende; monthly: 500 muda o limite do mês)
//   aiUserUsage/{uid}/days/{AAAA-MM-DD}       { count } usos da pessoa no dia
//   aiTenantUsage/{tenantId}/months/{AAAA-MM} { count } usos do personal + alunos no mês
// Usa o token do próprio usuário: as firestore.rules só deixam o contador subir de 1 em 1, nunca voltar.
// Em caso de dúvida (banco fora do ar, regras não publicadas), nega: é melhor do que gastar sem controle.

const limit = (name, def) => {
  const v = String(process.env[name] ?? '').trim();
  return /^\d+$/.test(v) ? Number(v) : def;
};
const deny = (status, error) => ({ ok: false, status, error });
const UNAVAILABLE = () => deny(503, 'Não consegui conferir o seu limite de IA agora. Tente em instantes.');

const root = () => `projects/${process.env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const url = (path) => `https://firestore.googleapis.com/v1/${root()}${path}`;
const headersOf = (req) => ({
  Authorization: `Bearer ${(req.headers.authorization || '').replace(/^Bearer\s+/i, '')}`,
  'Content-Type': 'application/json',
  // Com o App Check exigido no Firestore, a leitura só passa com a prova que o app enviou.
  ...(req.headers['x-firebase-appcheck'] ? { 'X-Firebase-AppCheck': req.headers['x-firebase-appcheck'] } : {}),
});

/** Documento → { fields, updateTime }; null se não existe; lança erro se não deu para ler. */
async function read(path, headers) {
  const r = await fetch(url(path), { headers });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Firestore ${r.status} em ${path.split('/')[1]}`);
  return r.json();
}
const intOf = (field) => Number(field?.integerValue ?? field?.doubleValue ?? NaN);

/** A pessoa pode usar a IA? → { ok: true, tenantId, monthly } ou { ok: false, status, error }. */
export async function checkAccess(uid, req) {
  const monthly = limit('AI_TENANT_MONTHLY', 300);
  if (process.env.AI_OPEN_TO_ALL === '1') return { ok: true, tenantId: null, monthly };
  const headers = headersOf(req);
  try {
    const me = (await read(`/users/${encodeURIComponent(uid)}`, headers))?.fields || {};
    const tenantId = me.tenantId?.stringValue;
    const role = me.role?.stringValue;
    if (!tenantId || !['personal', 'aluno'].includes(role)) {
      return deny(403, 'A IA está disponível para alunos vinculados a um personal. Entre com o código do seu personal em Perfil → Conta.');
    }
    const access = await read(`/aiAccess/${encodeURIComponent(tenantId)}`, headers);
    if (!access || access.fields?.active?.booleanValue === false) {
      return deny(403, role === 'personal'
        ? 'A IA ainda não foi liberada para a sua conta. Fale com o administrador do app.'
        : 'A IA não está liberada para o seu personal.');
    }
    const own = intOf(access.fields?.monthly);
    return { ok: true, tenantId, monthly: own >= 0 ? own : monthly };
  } catch (err) {
    console.error('Acesso à IA não conferido:', err.message);
    return UNAVAILABLE();
  }
}

/** Data de hoje no Brasil: AAAA-MM-DD. */
export const today = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);

/**
 * Registra um uso ANTES de chamar a IA (dia da pessoa + mês do personal, os dois ou nenhum).
 * Se dois pedidos chegam juntos, um deles relê e tenta de novo: ninguém passa do limite.
 */
export async function spend(uid, access, req) {
  const headers = headersOf(req);
  const day = today();
  const counters = [{ path: `/aiUserUsage/${uid}/days/${day}`, max: limit('AI_USER_DAILY', 20), error: 'Você atingiu o limite de usos da IA por hoje. Amanhã ela volta a funcionar.' }];
  if (access.tenantId) {
    counters.push({ path: `/aiTenantUsage/${access.tenantId}/months/${day.slice(0, 7)}`, max: access.monthly, error: 'O limite mensal de IA do seu personal foi atingido.' });
  }
  try {
    for (let attempt = 0; attempt < 6; attempt++) {
      const docs = await Promise.all(counters.map((c) => read(c.path, headers)));
      const counts = docs.map((d) => (d ? intOf(d.fields?.count) : 0));
      const full = counters.find((c, i) => !(counts[i] < c.max));
      if (full) return deny(429, full.error);
      const r = await fetch(url(':commit'), {
        method: 'POST', headers,
        body: JSON.stringify({
          writes: counters.map((c, i) => ({
            update: { name: root() + c.path, fields: { count: { integerValue: String(counts[i] + 1) } } },
            currentDocument: docs[i] ? { updateTime: docs[i].updateTime } : { exists: false },
          })),
        }),
      });
      if (r.ok) return { ok: true };
      // Outro pedido gravou no meio do caminho. As regras também recusam (403) um contador que já mudou.
      if (![400, 403, 409].includes(r.status)) throw new Error(`Firestore ${r.status} ao gravar o uso`);
      await new Promise((ok) => setTimeout(ok, 40 * 2 ** attempt * (0.5 + Math.random())));
    }
    throw new Error('não foi possível gravar o uso');
  } catch (err) {
    console.error('Uso da IA não registrado:', err.message);
    return UNAVAILABLE();
  }
}
