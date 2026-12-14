# Política de segurança

## Como reportar uma vulnerabilidade

Não abra uma issue pública. Use **Security → Report a vulnerability** neste repositório (GitHub Private Vulnerability Reporting). Respondo em até 5 dias úteis.

## Medidas implementadas

| Ameaça | Mitigação | Onde |
|---|---|---|
| Vazamento de segredos | Segredos só por variável de ambiente; `.env` no `.gitignore`; `.env.example` sem valores; app recusa iniciar em produção sem `JWT_SECRET` de 32+ caracteres; varredura com Gitleaks no CI | `backend/src/config.js`, `.github/workflows/ci.yml` |
| Roubo de sessão por XSS | JWT em cookie `httpOnly` + `Secure` + `SameSite=Strict` (prefixo `__Host-` em produção); o token nunca fica acessível ao JavaScript | `backend/src/auth.js` |
| XSS | React escapa a saída; Content-Security-Policy restritiva (`script-src 'self'`, `object-src 'none'`) | `backend/src/server.js` |
| CSRF | `SameSite=Strict` + cabeçalho obrigatório `X-Requested-With` em toda requisição que altera estado; CORS fechado por padrão | `backend/src/auth.js` |
| Acesso entre empresas (IDOR) | Toda consulta é filtrada por `company_id` vindo da sessão, nunca do cliente; testes automatizados de isolamento | `backend/src/db.js` (`getOwned`) |
| Escalada de privilégio | Papéis (`owner` / `admin` / `operator`) checados no servidor; papel recarregado do banco a cada requisição | `backend/src/auth.js` |
| Força bruta / credential stuffing | Rate limit no login (10 falhas / 15 min / IP), no cadastro e em toda a API | `backend/src/routes/auth.js` |
| Enumeração de usuários | Mensagem genérica e tempo constante no login (bcrypt contra hash fictício) | `backend/src/routes/auth.js` |
| Senhas | bcrypt com custo 12; política de no mínimo 8 caracteres com letras e números, até 72 bytes | `backend/src/lib/http.js` |
| Sessão roubada | Logout revoga **todas** as sessões (`token_version`); JWT com algoritmo fixo (HS256), `iss`/`aud` e validade de 8 h | `backend/src/auth.js` |
| SQL injection | Somente consultas parametrizadas; nomes de colunas vêm de lista fixa; curingas do `LIKE` escapados | `backend/src/routes/*` |
| Clickjacking / sniffing | `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, HSTS em produção (Helmet) | `backend/src/server.js` |
| DoS por payload | Corpo JSON limitado a 512 kB; limites de quantidade em listas e no empacotador | `backend/src/server.js`, `lib/packer.js` |
| Vazamento de informação | Erros 5xx retornam mensagem genérica (stack trace só no log do servidor); `X-Powered-By` desativado | `backend/src/server.js` |
| Dependências vulneráveis | `npm audit` no CI, Dependabot semanal e CodeQL | `.github/` |

Os testes ficam em `backend/test/security.test.js` e rodam com `npm test`.

## Antes de ir para produção

- Defina `NODE_ENV=production` e um `JWT_SECRET` forte, guardado no cofre de segredos da hospedagem.
- Sirva a aplicação só por HTTPS, atrás de um proxy reverso, e configure `TRUST_PROXY`.
- Faça backup do arquivo SQLite, ou migre para Postgres gerenciado.
