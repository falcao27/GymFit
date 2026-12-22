import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAccess, spend, today } from '../api/_lib/quota.js';

process.env.FIREBASE_PROJECT_ID = 'demo';
const req = { headers: { authorization: 'Bearer t', 'x-firebase-appcheck': 'prova' } };
const realFetch = globalThis.fetch;
console.error = () => {};

// Firestore mínimo em memória, com a mesma checagem de concorrência do verdadeiro.
function fakeDb(docs) {
  let clock = 1;
  const db = new Map(Object.entries(docs).map(([k, fields]) => [k, { fields, updateTime: String(clock++) }]));
  const seen = [];
  globalThis.fetch = async (u, o = {}) => {
    seen.push(o.headers);
    await new Promise((r) => setTimeout(r, Math.random() * 3));
    const path = decodeURIComponent(String(u).split('/documents')[1]);
    if (path !== ':commit') return db.has(path) ? Response.json(structuredClone(db.get(path))) : new Response('{}', { status: 404 });
    const { writes } = JSON.parse(o.body);
    const at = (w) => w.update.name.split('/documents')[1];
    if (!writes.every((w) => (w.currentDocument.exists === false ? !db.has(at(w)) : db.get(at(w))?.updateTime === w.currentDocument.updateTime))) return new Response('{}', { status: 409 });
    for (const w of writes) db.set(at(w), { fields: w.update.fields, updateTime: String(clock++) });
    return Response.json({});
  };
  return { db, seen, count: (p) => Number(db.get(p)?.fields.count.integerValue || 0) };
}
const user = (role, t) => ({ role: { stringValue: role }, ...(t ? { tenantId: { stringValue: t } } : { tenantId: { nullValue: null } }) });
test.afterEach(() => { globalThis.fetch = realFetch; delete process.env.AI_USER_DAILY; delete process.env.AI_OPEN_TO_ALL; });

test('IA só para personal liberado e os alunos dele', async () => {
  const f = fakeDb({ '/users/p1': user('personal', 't1'), '/users/a1': user('aluno', 't1'), '/users/novo': user('personal', 't2'), '/users/solto': user('aluno'), '/users/p3': user('personal', 't3'), '/aiAccess/t1': {}, '/aiAccess/t3': { active: { booleanValue: false } } });
  assert.equal((await checkAccess('p1', req)).ok, true);
  assert.equal((await checkAccess('a1', req)).tenantId, 't1');
  for (const u of ['novo', 'solto', 'p3', 'inexistente']) assert.equal((await checkAccess(u, req)).status, 403, u);
  assert.ok(f.seen.every((h) => h['X-Firebase-AppCheck'] === 'prova'));
});

test('limite diário da pessoa e mensal do personal', async () => {
  process.env.AI_USER_DAILY = '2';
  fakeDb({});
  const a = { tenantId: 't1', monthly: 3 };
  const s = []; for (const u of ['a', 'a', 'a', 'b', 'b']) s.push((await spend(u, a, req)).status || 200);
  assert.deepEqual(s, [200, 200, 429, 200, 429]);
});

test('pedidos simultâneos não passam do limite', async () => {
  const f = fakeDb({});
  const r = await Promise.all(Array.from({ length: 12 }, (_, i) => spend(`u${i}`, { tenantId: 't1', monthly: 3 }, req)));
  const ok = r.filter((x) => x.ok).length;
  assert.ok(ok >= 1 && ok <= 3, `${ok}`);
  assert.equal(f.count(`/aiTenantUsage/t1/months/${today().slice(0, 7)}`), ok);
});

test('banco fora do ar: nega em vez de gastar', async () => {
  for (const fn of [async () => { throw new Error('rede'); }, async () => new Response('{}', { status: 403 }), async () => new Response('{}', { status: 500 })]) {
    globalThis.fetch = fn;
    assert.equal((await checkAccess('p1', req)).status, 503);
    assert.equal((await spend('p1', { tenantId: 't1', monthly: 9 }, req)).status, 503);
  }
});

test('o dia vira à meia-noite do Brasil', () => { assert.equal(today(new Date('2026-12-23T02:59:00Z')), '2026-12-22'); assert.equal(today(new Date('2026-12-23T03:00:00Z')), '2026-12-23'); });
