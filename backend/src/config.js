/**
 * Configuração centralizada. Segredos vêm SOMENTE de variáveis de ambiente
 * (arquivo .env local, ignorado pelo git, ou o cofre de segredos da hospedagem).
 */
import crypto from 'node:crypto';

const env = process.env;
const isProd = env.NODE_ENV === 'production';

function jwtSecret() {
  const s = env.JWT_SECRET;
  if (s) {
    if (isProd && s.length < 32) throw new Error('JWT_SECRET deve ter pelo menos 32 caracteres em produção');
    return s;
  }
  if (isProd) throw new Error('JWT_SECRET é obrigatório em produção');
  // Desenvolvimento: segredo aleatório por processo (sessões caem ao reiniciar — nunca há segredo fixo no código)
  console.warn('[config] JWT_SECRET não definido — gerando segredo temporário de desenvolvimento.');
  return crypto.randomBytes(48).toString('hex');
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
