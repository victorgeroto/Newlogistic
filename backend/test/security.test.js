import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_FILE = ':memory:';
process.env.BCRYPT_ROUNDS = '4'; // testes rápidos
process.env.REGISTER_RATE_LIMIT = '100';
process.env.LOGIN_RATE_LIMIT = '5';

// Senha gerada em tempo de execução: nenhuma credencial fica escrita no repositório
const PASS = `Tst${(await import('node:crypto')).randomBytes(9).toString('base64url')}9a`;
const { app } = await import('../src/server.js');

let server, base;
before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

/** Cliente mínimo com "pote" de cookies. */
function client() {
  let cookie = '';
  return {
    get cookie() { return cookie; },
    set cookie(c) { cookie = c; },
    async call(path, { method = 'GET', body, csrf = true } = {}) {
      const res = await fetch(base + path, {
        method,
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(csrf ? { 'X-Requested-With': 'fetch' } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null, raw: text, setCookie: set };
    },
  };
}

let n = 0;
async function newCompany() {
  const c = client();
  n++;
  const r = await c.call('/auth/register', { method: 'POST', body: { companyName: `Empresa ${n}`, name: 'Dono', email: `dono${n}@teste.com`, password: PASS } });
  assert.equal(r.status, 201);
  return { c, email: `dono${n}@teste.com` };
}

test('cookie de sessão é httpOnly, SameSite=Strict e o token não vai no corpo', async () => {
  const c = client();
  const r = await c.call('/auth/register', { method: 'POST', body: { companyName: 'Cookie SA', name: 'Ana', email: 'cookie@teste.com', password: PASS } });
  assert.equal(r.status, 201);
  assert.match(r.setCookie, /HttpOnly/i);
  assert.match(r.setCookie, /SameSite=Strict/i);
  assert.equal(r.body.token, undefined);
  assert.ok(!r.raw.includes('password_hash'));
});

test('cabeçalhos de segurança (CSP, nosniff, frame) presentes', async () => {
  const r = await client().call('/health');
  assert.ok(r.headers.get('content-security-policy')?.includes("default-src 'self'"));
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-powered-by'), null);
});

test('rotas protegidas exigem sessão', async () => {
  const r = await client().call('/warehouses');
  assert.equal(r.status, 401);
});

test('JWT forjado/adulterado é rejeitado', async () => {
  const c = client();
  // Token com alg=none montado em tempo de execução (ataque clássico de JWT sem assinatura)
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  c.cookie = `nl_session=${b64({ alg: 'none' })}.${b64({ uid: 1, cid: 1 })}.`;
  assert.equal((await c.call('/warehouses')).status, 401);
});

test('isolamento multiempresa: empresa B não acessa dados da empresa A', async () => {
  const a = await newCompany();
  const b = await newCompany();
  const wh = await a.c.call('/warehouses', { method: 'POST', body: { name: 'CD A', aisles: 2, racks_per_aisle: 2, levels: 2 } });
  assert.equal(wh.status, 201);
  const id = wh.body.id;
  assert.equal((await b.c.call(`/warehouses/${id}`)).status, 404);
  assert.equal((await b.c.call(`/warehouses/${id}`, { method: 'PUT', body: { name: 'hack' } })).status, 404);
  assert.equal((await b.c.call(`/warehouses/${id}/products`, { method: 'POST', body: { sku: 'X', name: 'X', aisle: 1, rack: 1, level: 1 } })).status, 404);
  assert.equal((await b.c.call(`/warehouses/${id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await b.c.call('/warehouses')).body.length, 0);
  assert.equal((await a.c.call(`/warehouses/${id}`)).body.name, 'CD A');
});

test('CSRF: alteração sem X-Requested-With é bloqueada', async () => {
  const { c } = await newCompany();
  const r = await c.call('/warehouses', { method: 'POST', body: { name: 'x', aisles: 1, racks_per_aisle: 1, levels: 1 }, csrf: false });
  assert.equal(r.status, 403);
});

test('operador não altera configurações da empresa', async () => {
  const { c } = await newCompany();
  const created = await c.call('/users', { method: 'POST', body: { name: 'Op', email: `op${n}@teste.com`, password: PASS } });
  assert.equal(created.body.role, 'operator');
  const op = client();
  assert.equal((await op.call('/auth/login', { method: 'POST', body: { email: `op${n}@teste.com`, password: PASS } })).status, 200);
  assert.equal((await op.call('/company', { method: 'PUT', body: { name: 'hack' } })).status, 403);
  assert.equal((await op.call('/users', { method: 'POST', body: { name: 'Xavier', email: 'x@x.com', password: PASS } })).status, 403);
});

test('admin não consegue se promover via role arbitrário', async () => {
  const { c } = await newCompany();
  const r = await c.call('/users', { method: 'POST', body: { name: 'Xavier', email: `own${n}@teste.com`, password: PASS, role: 'owner' } });
  assert.equal(r.body.role, 'operator');
});

test('logout revoga a sessão mesmo que o cookie antigo seja reaproveitado', async () => {
  const { c } = await newCompany();
  const stolen = c.cookie;
  assert.equal((await c.call('/auth/logout', { method: 'POST' })).status, 204);
  const attacker = client();
  attacker.cookie = stolen;
  assert.equal((await attacker.call('/warehouses')).status, 401);
});

test('senha fraca é recusada e login não revela se o e-mail existe', async () => {
  const c = client();
  const weak = await c.call('/auth/register', { method: 'POST', body: { companyName: 'Fraca', name: 'Fulano', email: 'fraca@teste.com', password: '12345678' } });
  assert.equal(weak.status, 400);
  const { email } = await newCompany();
  const wrongPass = await client().call('/auth/login', { method: 'POST', body: { email, password: 'errada123' } });
  const noUser = await client().call('/auth/login', { method: 'POST', body: { email: 'ninguem@teste.com', password: 'errada123' } });
  assert.equal(wrongPass.status, 401);
  assert.equal(noUser.status, 401);
  assert.equal(wrongPass.body.error, noUser.body.error);
});

test('força bruta no login é bloqueada (429) após o limite', async () => {
  const c = client();
  let last;
  for (let i = 0; i < 7; i++) {
    last = await c.call('/auth/login', { method: 'POST', body: { email: 'alvo@teste.com', password: `tentativa${i}` } });
  }
  assert.equal(last.status, 429);
});

test('injeção no campo de busca é tratada como texto literal', async () => {
  const { c } = await newCompany();
  const wh = await c.call('/warehouses', { method: 'POST', body: { name: 'CD', aisles: 1, racks_per_aisle: 2, levels: 1 } });
  await c.call(`/warehouses/${wh.body.id}/products`, { method: 'POST', body: { sku: 'A1', name: 'Água', aisle: 1, rack: 1, level: 1 } });
  const all = await c.call(`/warehouses/${wh.body.id}/search?q=${encodeURIComponent('%')}`);
  assert.equal(all.body.length, 0);
  const sqli = await c.call(`/warehouses/${wh.body.id}/search?q=${encodeURIComponent("' OR 1=1 --")}`);
  assert.equal(sqli.status, 200);
  assert.equal(sqli.body.length, 0);
});

test('erros internos não vazam detalhes; JSON inválido retorna 400', async () => {
  const res = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: '{bad json' });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.ok(!JSON.stringify(body).includes('at '));
});
