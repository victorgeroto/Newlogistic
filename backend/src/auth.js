import jwt from 'jsonwebtoken';
import { q } from './db.js';
import { HttpError } from './lib/http.js';
import { config } from './config.js';

const JWT_OPTS = { algorithm: 'HS256', issuer: 'newlogistic', audience: 'newlogistic-web' };
const SESSION_HOURS = 8;

/**
 * Sessão em cookie httpOnly (inacessível a JavaScript → mitiga roubo de token por XSS).
 * Em produção usa o prefixo __Host-, que exige Secure, path=/ e nenhum Domain.
 */
export const COOKIE = config.isProd ? '__Host-nl_session' : 'nl_session';

export function startSession(res, user) {
  const token = jwt.sign(
    { uid: user.id, cid: user.company_id, tv: user.token_version ?? 0 },
    config.jwtSecret,
    { ...JWT_OPTS, expiresIn: `${SESSION_HOURS}h` }
  );
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_HOURS * 3600 * 1000,
  });
}

export function endSession(res) {
  res.clearCookie(COOKIE, { httpOnly: true, secure: config.isProd, sameSite: 'strict', path: '/' });
}

function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return null; }
    }
  }
  return null;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Defesa CSRF em camadas: além do SameSite=Strict, toda requisição que altera estado
 * precisa do cabeçalho X-Requested-With — um formulário de outro site não consegue enviá-lo
 * sem preflight CORS, que só é liberado para origens configuradas.
 */
export function csrfGuard(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (req.get('X-Requested-With') !== 'fetch') return next(new HttpError(403, 'Requisição bloqueada (CSRF)'));
  next();
}

export function authRequired(req, _res, next) {
  const token = readCookie(req, COOKIE);
  if (!token) return next(new HttpError(401, 'Não autenticado'));
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { ...JWT_OPTS, algorithms: ['HS256'] });
  } catch {
    return next(new HttpError(401, 'Sessão inválida ou expirada'));
  }
  // Recarrega do banco: usuário removido, papel alterado ou sessão revogada perdem acesso na hora.
  const user = q.get('SELECT id, company_id, name, email, role, token_version FROM users WHERE id = ?', payload.uid);
  if (!user || user.company_id !== payload.cid || user.token_version !== payload.tv) {
    return next(new HttpError(401, 'Sessão inválida'));
  }
  const { token_version, ...safe } = user;
  req.user = safe;
  req.companyId = user.company_id;
  next();
}

export const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user.role) ? next() : next(new HttpError(403, 'Sem permissão para esta ação'));

export const canManage = requireRole('owner', 'admin');
