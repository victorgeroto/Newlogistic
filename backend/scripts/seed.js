/**
 * Seed completa de demonstração.
 *
 *   npm run seed              cria a empresa demo (falha se já existir)
 *   npm run seed -- --reset   apaga a empresa demo e recria do zero
 *
 * Senha: use SEED_PASSWORD (no .env ou na linha de comando). Se não informar,
 * uma senha forte aleatória é gerada e exibida só no seu terminal — nada fica salvo no repositório.
 */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { q, tx } from '../src/db.js';
import { config } from '../src/config.js';
import { seedCompany } from '../src/lib/seed.js';
import { password as validatePassword } from '../src/lib/http.js';

const COMPANY = 'Logística Modelo';
const SLUG = 'logistica-modelo-demo';
const USERS = [
  { name: 'Marina Costa', email: 'owner@demo.newlogistic.dev', role: 'owner' },
  { name: 'Rafael Lima', email: 'admin@demo.newlogistic.dev', role: 'admin' },
  { name: 'João Pereira', email: 'operador@demo.newlogistic.dev', role: 'operator' },
];

const c = { dim: (s) => `\x1b[2m${s}\x1b[0m`, bold: (s) => `\x1b[1m${s}\x1b[0m`, ok: (s) => `\x1b[32m${s}\x1b[0m`, brown: (s) => `\x1b[33m${s}\x1b[0m` };
const step = (msg) => console.log(`${c.brown('›')} ${msg}`);

const reset = process.argv.includes('--reset');
const started = Date.now();

console.log(c.bold('\nNewLogistic — seed de demonstração\n'));

const existing = q.get('SELECT id FROM companies WHERE slug = ?', SLUG);
if (existing) {
  if (!reset) {
    console.log(`A empresa demo já existe. Para recriar do zero rode: ${c.bold('npm run seed -- --reset')}\n`);
    process.exit(1);
  }
  q.run('DELETE FROM companies WHERE id = ?', existing.id);
  step('Empresa demo anterior removida (--reset)');
}
for (const u of USERS) {
  const other = q.get('SELECT company_id FROM users WHERE email = ?', u.email);
  if (other) {
    console.error(`O e-mail ${u.email} já pertence a outra empresa. Abortando.`);
    process.exit(1);
  }
}

let password = process.env.SEED_PASSWORD;
if (password) validatePassword(password);
else password = `Demo-${crypto.randomBytes(6).toString('base64url')}-7`;

const hash = bcrypt.hashSync(password, config.bcryptRounds);
const cid = tx(() => {
  const id = Number(q.run(
    'INSERT INTO companies (name, slug, primary_color, accent_color, scene_background) VALUES (?, ?, ?, ?, ?)',
    COMPANY, SLUG, '#3b2418', '#c69c72', '#141110'
  ).lastInsertRowid);
  for (const u of USERS) {
    q.run('INSERT INTO users (company_id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)', id, u.name, u.email, hash, u.role);
  }
  return id;
});
step(`Empresa "${COMPANY}" criada com ${USERS.length} usuários (proprietário, administrador, operador)`);

const summary = seedCompany(cid, (msg) => step(msg));

console.log(`\n${c.ok('✔ Seed concluída')} em ${((Date.now() - started) / 1000).toFixed(1)} s`);
console.log(c.dim(`  ${summary.warehouses} armazéns · ${summary.products} produtos · ${summary.divergences} divergências · ${summary.orders} pedidos · ${summary.trucks} veículos · ${summary.plans} planos de carga\n`));
console.log(c.bold('Acesse http://localhost:5173 com:'));
for (const u of USERS) console.log(`  ${u.role.padEnd(9)} ${u.email}`);
console.log(`  senha     ${c.bold(password)}${process.env.SEED_PASSWORD ? '' : c.dim('  (gerada agora — anote; defina SEED_PASSWORD para fixar)')}\n`);
