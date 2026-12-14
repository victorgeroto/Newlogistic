<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="frontend/public/logo-dark.svg">
  <img src="frontend/public/logo.svg" alt="NewLogistic" height="72">
</picture>

**Plataforma SaaS multiempresa de logística em 3D: gêmeo digital do armazém e otimização de carga de caminhões, direto no navegador.**

[![CI](https://github.com/victorgeroto/Newlogistic/actions/workflows/ci.yml/badge.svg)](https://github.com/victorgeroto/Newlogistic/actions/workflows/ci.yml)
[![CodeQL](https://github.com/victorgeroto/Newlogistic/actions/workflows/codeql.yml/badge.svg)](https://github.com/victorgeroto/Newlogistic/actions/workflows/codeql.yml)
![License](https://img.shields.io/badge/license-MIT-blue)
![Node](https://img.shields.io/badge/node-%E2%89%A522.13-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Three.js](https://img.shields.io/badge/three.js-R3F-000000?logo=three.js)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)

</div>

<!-- Para o portfólio: grave um GIF (ScreenToGif / Kap), salve em docs/demo.gif e descomente a linha abaixo.
<p align="center"><img src="docs/demo.gif" alt="Demonstração do NewLogistic" width="900"></p>
-->

## Sobre o projeto

O NewLogistic junta, numa única plataforma, duas ferramentas que costumam ser vendidas separadamente:

| Módulo | Problema que resolve |
|---|---|
| **CD 3D**, o gêmeo digital do armazém | Encontrar um produto no armazém, separar um pedido pelo menor caminho e achar divergências entre o estoque do sistema e o físico. |
| **CargoFit**, otimizador de carga 3D | Decidir como arrumar a carga no caminhão (o "Tetris" logístico) respeitando dimensões, peso, empilhamento, ordem de entrega e limite por eixo. |

A plataforma é **multiempresa**: cada empresa cria o seu espaço, com equipe, permissões, armazéns, frota e **identidade visual própria** (logo, cores e fundo das cenas 3D). Os dados de uma empresa nunca são visíveis para outra, e isso é garantido no servidor e coberto por testes automatizados.

## Funcionalidades

### 🏭 CD 3D
- Armazém configurável: número de ruas, posições, níveis, dimensões e cores.
- **Localizar produto** por SKU ou nome: a posição pisca no 3D.
- **Rota de picking otimizada** (vizinho mais próximo + 2-opt) que respeita corredores e cabeceiras, com um operador animado percorrendo o trajeto e a distância total em metros.
- **Divergências de inventário**: registre a contagem física, veja em vermelho onde o físico difere do sistema e ajuste o estoque com um clique.
- Pedidos: criação, rota e confirmação da separação, que baixa o estoque.

### 📦 CargoFit
- Empacotamento 3D por heurística de *extreme points* com:
  - limite de peso do veículo;
  - apoio mínimo de 75% da base (nada flutua);
  - itens "não empilháveis" e regra de peso entre caixas sobrepostas;
  - rotação livre, só no eixo vertical ("este lado para cima") ou proibida;
  - **multi-entrega**: a última parada é carregada primeiro, junto à cabine.
- **Carga por eixo** (equilíbrio de momentos) e **centro de gravidade**, com alertas de risco.
- Animação passo a passo da sequência de carregamento.

### 🎬 Simulação integrada
- Junta os dois módulos numa cena só: o **galpão** com as estantes, a **doca** e o **caminhão** de ré no pátio.
- Usa os dados salvos: escolha um armazém, um pedido e um plano de carga.
- O operador percorre a rota de picking com o carrinho, leva o pedido à doca e, em seguida, os volumes do plano entram no baú na sequência calculada pelo CargoFit.
- Linha do tempo com play/pausa, velocidade (1× a 20×) e avanço manual; câmeras de visão geral, seguindo o operador e na doca.
- Indicadores ao vivo: distância percorrida, itens separados, volumes e peso já carregados, além do registro de eventos.

### 🏢 Plataforma
- Cadastro self-service da empresa; papéis de **proprietário**, **administrador** e **operador**.
- Personalização visual por empresa, aplicada em toda a interface e nas cenas 3D.
- Dados de demonstração gerados com um clique.

## Arquitetura

```mermaid
flowchart LR
  subgraph Browser
    UI[React 19 + TypeScript]
    R3F[React Three Fiber / drei<br/>cenas 3D]
    UI --- R3F
  end
  subgraph API[Node.js · Express 5]
    MW[Helmet · Rate limit · CSRF<br/>Sessão JWT em cookie httpOnly]
    T[Isolamento por empresa<br/>company_id da sessão]
    PK[Empacotador 3D<br/>extreme points]
    RT[Rota de picking<br/>NN + 2-opt]
    MW --> T --> PK & RT
  end
  DB[(SQLite<br/>node:sqlite)]
  UI -- "fetch /api (same-origin)" --> MW
  T --> DB
```

## Stack

| Camada | Tecnologias |
|---|---|
| Frontend | React 19, TypeScript (strict), Vite, three.js, @react-three/fiber, @react-three/drei, zustand, React Router |
| Backend | Node.js 22+, Express 5, SQLite nativo (`node:sqlite`, sem dependência nativa), JWT, bcrypt, Helmet, express-rate-limit |
| Qualidade | `node:test` (19 testes de algoritmos e de segurança), GitHub Actions, CodeQL, Gitleaks, Dependabot |

## Segurança

O projeto foi construído seguindo o **OWASP Top 10**. O detalhamento está em [SECURITY.md](SECURITY.md).

- Sessão em **cookie `httpOnly` + `SameSite=Strict`**: o token nunca fica acessível ao JavaScript.
- **CSRF** bloqueado por SameSite e por um cabeçalho obrigatório; **CSP** restritiva contra XSS.
- **Isolamento multiempresa** testado: a empresa B recebe 404 ao tentar ler, alterar ou excluir dados da A.
- **Rate limit** contra força bruta, login em **tempo constante** (sem enumeração de e-mails) e bcrypt com custo 12.
- **Logout revoga todas as sessões**; JWT com algoritmo fixo, `iss`/`aud` e expiração.
- **Nenhum segredo no código**: só variáveis de ambiente, `.env` ignorado pelo git e Gitleaks no CI.

## Como rodar

Pré-requisito: **Node.js 22.13+** (recomendado 24, veja `.nvmrc`).

```bash
git clone https://github.com/victorgeroto/Newlogistic.git
cd Newlogistic

# API
cd backend
cp .env.example .env        # opcional em dev; obrigatório preencher JWT_SECRET em produção
npm install
npm run dev                 # http://localhost:4000

# Web (outro terminal)
cd frontend
npm install
npm run dev                 # http://localhost:5173
```

Acesse http://localhost:5173, clique em **Criar espaço** e, no Painel, em **Gerar dados de demonstração**.

### Dados de demonstração completos (seed)

```bash
cd backend
npm run seed             # cria a empresa "Logística Modelo"
npm run seed -- --reset  # apaga e recria do zero
```

A seed mostra no terminal cada etapa do que está criando:
- 2 armazéns com cerca de 480 produtos, divergências e pedidos;
- 4 veículos: VUC, Toco, Truck e Carreta;
- 4 planos de carga, incluindo um com excesso de peso e alertas de eixo;
- 3 usuários: proprietário, administrador e operador.

A senha é gerada na hora e aparece só no seu terminal. Para usar uma senha fixa, defina `SEED_PASSWORD` no `.env`.

### Produção

```bash
cd frontend && npm ci && npm run build
cd ../backend && npm ci --omit=dev
NODE_ENV=production JWT_SECRET="<segredo de 32+ caracteres>" npm start
```

O backend serve o frontend compilado na mesma origem. A configuração completa está em [`backend/.env.example`](backend/.env.example).

### Testes

```bash
cd backend && npm test
```

## Estrutura

```
.
├── backend/
│   ├── src/
│   │   ├── config.js          # configuração e segredos (somente env)
│   │   ├── auth.js            # sessão, CSRF e papéis
│   │   ├── db.js              # schema SQLite e isolamento por empresa
│   │   ├── lib/packer.js      # empacotamento 3D (CargoFit)
│   │   ├── lib/routing.js     # rota de picking
│   │   └── routes/            # auth, empresa, armazéns, carga, demo
│   └── test/                  # algoritmos + segurança
├── frontend/src/
│   ├── three/                 # cenas 3D (armazém, caminhão e simulação integrada)
│   ├── pages/                 # telas
│   └── api.ts                 # cliente HTTP e estado da sessão
└── .github/                   # CI, CodeQL, Dependabot
```

## Roadmap

- [ ] Importação de produtos e cargas por CSV e integração com ERP/WMS.
- [ ] Melhorar o empacotador com *simulated annealing* e cargas paletizadas.
- [ ] Atualização em tempo real via WebSocket (vários operadores ao mesmo tempo).
- [ ] Postgres com *row-level security* para escalar.
- [ ] Testes E2E com Playwright.

## Licença

[MIT](LICENSE)
