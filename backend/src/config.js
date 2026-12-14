/**
 * Configuração centralizada. Segredos vêm SOMENTE de variáveis de ambiente
 * (arquivo .env local, ignorado pelo git, ou o cofre de segredos da hospedagem).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const env = process.env;
const isProd = env.NODE_ENV === 'production';

function jwtSecret() {
  const s = env.JWT_SECRET;
  if (s) {
    if (isProd && s.length < 32) throw new Error('JWT_SECRET deve ter pelo menos 32 caracteres em produção');
    return s;
  }
  if (isProd) throw new Error('JWT_SECRET é obrigatório em produção');
  // Testes (banco em memória): segredo aleatório por processo.
  if (env.DB_FILE === ':memory:') return crypto.randomBytes(48).toString('hex');
  // Desenvolvimento: segredo aleatório gerado uma única vez e guardado ao lado do banco local
  // (pasta data/, ignorada pelo git). Assim o --watch pode reiniciar sem derrubar a sessão,
  // e nunca existe segredo fixo no código.
  const file = path.join(path.dirname(path.resolve(env.DB_FILE || 'data/newlogistic.db')), '.dev-jwt-secret');
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    const secret = crypto.randomBytes(48).toString('hex');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, secret, { mode: 0o600 });
    console.warn(`[config] JWT_SECRET não definido — segredo de desenvolvimento criado em ${file}`);
    return secret;
  }
}

export const config = Object.freeze({
  isProd,
  port: Number(env.PORT) || 4000,
  jwtSecret: jwtSecret(),
  corsOrigins: env.CORS_ORIGIN ? env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean) : [],
  // Número de proxies confiáveis à frente da app (ex.: 1 atrás de Nginx/Render/Fly). Afeta o IP usado no rate limit.
  trustProxy: env.TRUST_PROXY ? Number(env.TRUST_PROXY) : 0,
  bcryptRounds: Number(env.BCRYPT_ROUNDS) || 12,
  // Tentativas de login com falha por IP a cada 15 min / cadastros por IP por hora
  loginRateLimit: Number(env.LOGIN_RATE_LIMIT) || 10,
  registerRateLimit: Number(env.REGISTER_RATE_LIMIT) || 5,
});
