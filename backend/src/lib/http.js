export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const bad = (msg) => new HttpError(400, msg);

export function str(v, field, { min = 1, max = 200, optional = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (optional) return null;
    throw bad(`Campo "${field}" é obrigatório`);
  }
  const s = String(v).trim();
  if (s.length < min || s.length > max) throw bad(`Campo "${field}" deve ter entre ${min} e ${max} caracteres`);
  return s;
}

export function num(v, field, { min = -Infinity, max = Infinity, int = false, optional = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (optional) return null;
    throw bad(`Campo "${field}" é obrigatório`);
  }
  const n = Number(v);
  if (!Number.isFinite(n)) throw bad(`Campo "${field}" deve ser numérico`);
  if (int && !Number.isInteger(n)) throw bad(`Campo "${field}" deve ser inteiro`);
  if (n < min || n > max) throw bad(`Campo "${field}" deve estar entre ${min} e ${max}`);
  return n;
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
export function email(v, field = 'email') {
  const s = str(v, field, { max: 254 }).toLowerCase();
  if (!EMAIL.test(s)) throw bad('E-mail inválido');
  return s;
}

/** Política de senha: 8+ caracteres, letras e números, máx. 72 bytes (limite do bcrypt). */
export function password(v, field = 'password') {
  if (typeof v !== 'string' || v.length < 8) throw bad('A senha deve ter pelo menos 8 caracteres');
  if (Buffer.byteLength(v, 'utf8') > 72) throw bad('A senha deve ter no máximo 72 bytes');
  if (!/[A-Za-z]/.test(v) || !/\d/.test(v)) throw bad('A senha deve conter letras e números');
  return v;
}

/** Escapa curingas do LIKE (% e _) para busca literal. Usar com ESCAPE '\\'. */
export const likeEscape = (s) => String(s).replace(/[\\%_]/g, (c) => `\\${c}`);

const HEX =/^#[0-9a-fA-F]{6}$/;
export function color(v, field, { optional = true } = {}) {
  if (v === undefined || v === null || v === '') {
    if (optional) return null;
    throw bad(`Campo "${field}" é obrigatório`);
  }
  if (!HEX.test(v)) throw bad(`Campo "${field}" deve ser uma cor no formato #rrggbb`);
  return v.toLowerCase();
}

export function url(v, field) {
  if (v === undefined || v === null || v === '') return null;
  try {
    const u = new URL(String(v));
    if (!['http:', 'https:'].includes(u.protocol)) throw new Error();
    return u.toString();
  } catch {
    throw bad(`Campo "${field}" deve ser uma URL http(s) válida`);
  }
}

/** Aplica só os campos enviados (PATCH semântico). */
export function pick(body, spec) {
  const out = {};
  for (const [key, parse] of Object.entries(spec)) {
    if (body[key] !== undefined) out[key] = parse(body[key], key);
  }
  return out;
}
