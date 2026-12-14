import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import './db.js';
import { authRequired, csrfGuard } from './auth.js';
import authRoutes from './routes/auth.js';
import companyRoutes from './routes/company.js';
import warehouseRoutes from './routes/warehouses.js';
import cargoRoutes from './routes/cargo.js';
import demoRoutes from './routes/demo.js';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

// Cabeçalhos de segurança (CSP, HSTS, X-Content-Type-Options, frame-ancestors, etc.)
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        // React/drei aplicam estilos inline via atributo style
        'style-src': ["'self'", "'unsafe-inline'"],
        // logos das empresas podem vir de URLs https externas
        'img-src': ["'self'", 'data:', 'blob:', 'https:'],
        'connect-src': ["'self'"],
        'worker-src': ["'self'", 'blob:'],
        'object-src': ["'none'"],
        'frame-ancestors': ["'none'"],
        'upgrade-insecure-requests': config.isProd ? [] : null,
      },
    },
    hsts: config.isProd,
    crossOriginEmbedderPolicy: false,
  })
);

// CORS só é aberto para origens explicitamente configuradas (padrão: mesma origem).
if (config.corsOrigins.length) {
  app.use(cors({ origin: config.corsOrigins, credentials: true, allowedHeaders: ['Content-Type', 'X-Requested-With'] }));
}

app.use(express.json({ limit: '512kb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));

// Limite geral contra abuso/DoS na API
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Muitas requisições' } }));
app.use('/api/auth', authRoutes);

// Tudo abaixo exige sessão válida, proteção CSRF e é isolado por empresa (req.companyId)
const api = express.Router();
api.use(authRequired, csrfGuard);
api.use(companyRoutes, warehouseRoutes, cargoRoutes, demoRoutes);
app.use('/api', api);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada' }));

// Produção: serve o frontend compilado
const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '../../frontend/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1y', immutable: true }));
  app.get(/^\/(?!api).*/, (_req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(dist, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Requisição muito grande' });
  if (err.code === 'ERR_SQLITE_ERROR' && /UNIQUE/.test(err.message)) {
    return res.status(409).json({ error: 'Registro duplicado (SKU, posição ou código já em uso)' });
  }
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  // Nunca expõe stack trace ou detalhes internos ao cliente
  res.status(status).json({ error: status >= 500 ? 'Erro interno' : err.message });
});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  app.listen(config.port, () => console.log(`API NewLogistic em http://localhost:${config.port}`));
}
