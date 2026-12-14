import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { q, getOwned } from '../db.js';
import { canManage, requireRole } from '../auth.js';
import { HttpError, str, color, url, pick, email as emailField, password as passwordField } from '../lib/http.js';
import { config } from '../config.js';
import { publicCompany } from './auth.js';

const r = Router();

r.get('/company', (req, res) => {
  res.json(publicCompany(q.get('SELECT * FROM companies WHERE id = ?', req.companyId)));
});

r.put('/company', canManage, (req, res) => {
  const data = pick(req.body, {
    name: (v, k) => str(v, k, { min: 2, max: 120 }),
    primary_color: (v, k) => color(v, k, { optional: false }),
    accent_color: (v, k) => color(v, k, { optional: false }),
    scene_background: (v, k) => color(v, k, { optional: false }),
    logo_url: url,
  });
  const keys = Object.keys(data);
  if (keys.length) {
    q.run(`UPDATE companies SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => data[k]), req.companyId);
  }
  res.json(publicCompany(q.get('SELECT * FROM companies WHERE id = ?', req.companyId)));
});

r.get('/users', (req, res) => {
  res.json(q.all('SELECT id, name, email, role, created_at FROM users WHERE company_id = ? ORDER BY id', req.companyId));
});

r.post('/users', canManage, (req, res) => {
  const name = str(req.body.name, 'name', { min: 2, max: 120 });
  const email = emailField(req.body.email);
  const password = passwordField(req.body.password);
  const role = req.body.role === 'admin' ? 'admin' : 'operator';
  if (role === 'admin' && req.user.role !== 'owner') throw new HttpError(403, 'Apenas o proprietário cria administradores');
  if (q.get('SELECT 1 FROM users WHERE email = ?', email)) throw new HttpError(409, 'E-mail já cadastrado');
  const info = q.run(
    'INSERT INTO users (company_id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
    req.companyId, name, email, bcrypt.hashSync(password, config.bcryptRounds), role
  );
  res.status(201).json(q.get('SELECT id, name, email, role, created_at FROM users WHERE id = ?', Number(info.lastInsertRowid)));
});

r.delete('/users/:id', canManage, (req, res) => {
  const u = getOwned('users', req.params.id, req.companyId);
  if (u.id === req.user.id) throw new HttpError(400, 'Você não pode remover a si mesmo');
  if (u.role === 'owner') throw new HttpError(400, 'O proprietário não pode ser removido');
  if (u.role === 'admin' && req.user.role !== 'owner') throw new HttpError(403, 'Apenas o proprietário remove administradores');
  q.run('DELETE FROM users WHERE id = ?', u.id);
  res.status(204).end();
});

r.delete('/company', requireRole('owner'), (req, res) => {
  q.run('DELETE FROM companies WHERE id = ?', req.companyId);
  res.status(204).end();
});

export default r;
