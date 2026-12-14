import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { q, tx } from '../db.js';
import { authRequired, csrfGuard, endSession, startSession } from '../auth.js';
import { config } from '../config.js';
import { HttpError, str, password as passwordField, email as emailField } from '../lib/http.js';

const r = Router();

// Força bruta / credential stuffing: limita tentativas por IP.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.loginRateLimit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Muitas tentativas. Aguarde 15 minutos.' },
});
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: config.registerRateLimit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Limite de cadastros atingido. Tente mais tarde.' },
});

// Hash fictício: o login leva o mesmo tempo exista ou não o e-mail (evita enumeração de usuários por tempo).
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), config.bcryptRounds);

function slugify(name) {
  const base = name
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
    .slice(0, 40) || 'empresa';
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

export function publicCompany(c) {
  return {
    id: c.id, name: c.name, slug: c.slug, primary_color: c.primary_color,
    accent_color: c.accent_color, scene_background: c.scene_background, logo_url: c.logo_url,
  };
}

const publicUser = ({ id, company_id, name, email, role }) => ({ id, company_id, name, email, role });

r.use(csrfGuard);

r.post('/register', registerLimiter, (req, res) => {
  const companyName = str(req.body.companyName, 'companyName', { min: 2, max: 120 });
  const name = str(req.body.name, 'name', { min: 2, max: 120 });
  const email = emailField(req.body.email);
  const password = passwordField(req.body.password);
  if (q.get('SELECT 1 FROM users WHERE email = ?', email)) throw new HttpError(409, 'E-mail já cadastrado');

  const hash = bcrypt.hashSync(password, config.bcryptRounds);
  const { user, company } = tx(() => {
    const c = q.run('INSERT INTO companies (name, slug) VALUES (?, ?)', companyName, slugify(companyName));
    const cid = Number(c.lastInsertRowid);
    const u = q.run(
      "INSERT INTO users (company_id, name, email, password_hash, role) VALUES (?, ?, ?, ?, 'owner')",
      cid, name, email, hash
    );
    return {
      user: q.get('SELECT * FROM users WHERE id = ?', Number(u.lastInsertRowid)),
      company: q.get('SELECT * FROM companies WHERE id = ?', cid),
    };
  });
  startSession(res, user);
  res.status(201).json({ user: publicUser(user), company: publicCompany(company) });
});

r.post('/login', loginLimiter, (req, res) => {
  const email = String(req.body.email ?? '').trim().toLowerCase().slice(0, 254);
  const password = String(req.body.password ?? '').slice(0, 200);
  const row = email ? q.get('SELECT * FROM users WHERE email = ?', email) : null;
  const ok = bcrypt.compareSync(password, row ? row.password_hash : DUMMY_HASH);
  if (!row || !ok) throw new HttpError(401, 'E-mail ou senha incorretos');
  const company = q.get('SELECT * FROM companies WHERE id = ?', row.company_id);
  startSession(res, row);
  res.json({ user: publicUser(row), company: publicCompany(company) });
});

/** Encerra TODAS as sessões do usuário (incrementa a versão do token). */
r.post('/logout', authRequired, (req, res) => {
  q.run('UPDATE users SET token_version = token_version + 1 WHERE id = ?', req.user.id);
  endSession(res);
  res.status(204).end();
});

r.get('/me', authRequired, (req, res) => {
  const company = q.get('SELECT * FROM companies WHERE id = ?', req.companyId);
  res.json({ user: req.user, company: publicCompany(company) });
});

export default r;
