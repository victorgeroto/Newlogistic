import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const file = process.env.DB_FILE || path.resolve('data/newlogistic.db');
if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });

export const db = new DatabaseSync(file);
db.exec('PRAGMA foreign_keys = ON;');
if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  primary_color TEXT NOT NULL DEFAULT '#3b2418',
  accent_color TEXT NOT NULL DEFAULT '#c69c72',
  scene_background TEXT NOT NULL DEFAULT '#141110',
  logo_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','admin','operator')),
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS warehouses (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  aisles INTEGER NOT NULL,
  racks_per_aisle INTEGER NOT NULL,
  levels INTEGER NOT NULL,
  bay_width REAL NOT NULL DEFAULT 2.7,
  bay_depth REAL NOT NULL DEFAULT 1.1,
  level_height REAL NOT NULL DEFAULT 1.5,
  aisle_width REAL NOT NULL DEFAULT 3.0,
  floor_color TEXT NOT NULL DEFAULT '#d9c6ae',
  rack_color TEXT NOT NULL DEFAULT '#3b2418',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT,
  aisle INTEGER NOT NULL,
  rack INTEGER NOT NULL,
  level INTEGER NOT NULL,
  qty_system INTEGER NOT NULL DEFAULT 0,
  qty_counted INTEGER,
  counted_at TEXT,
  color TEXT,
  UNIQUE (warehouse_id, sku),
  UNIQUE (warehouse_id, aisle, rack, level)
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','picked')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  picked_at TEXT,
  UNIQUE (warehouse_id, code)
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  qty INTEGER NOT NULL CHECK (qty > 0)
);

CREATE TABLE IF NOT EXISTS trucks (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  length REAL NOT NULL,
  width REAL NOT NULL,
  height REAL NOT NULL,
  max_weight REAL NOT NULL,
  front_axle_x REAL,
  rear_axle_x REAL,
  front_axle_max REAL,
  rear_axle_max REAL,
  color TEXT NOT NULL DEFAULT '#f5efe6',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS load_plans (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  truck_id INTEGER NOT NULL REFERENCES trucks(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  items_json TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_users_company ON users(company_id);
CREATE INDEX IF NOT EXISTS idx_wh_company ON warehouses(company_id);
CREATE INDEX IF NOT EXISTS idx_products_wh ON products(warehouse_id);
CREATE INDEX IF NOT EXISTS idx_orders_wh ON orders(warehouse_id);
CREATE INDEX IF NOT EXISTS idx_trucks_company ON trucks(company_id);
CREATE INDEX IF NOT EXISTS idx_plans_company ON load_plans(company_id);
`);

// Migração: bancos criados antes da revogação de sessão
if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'token_version')) {
  db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0');
}

// Migração idempotente: paleta antiga (azul/laranja) → paleta marrom.
// Só troca valores que ainda estão no padrão antigo; cores escolhidas pela empresa são preservadas.
{
  const swaps = [
    ['companies', 'primary_color', '#2563eb', '#3b2418'],
    ['companies', 'accent_color', '#f59e0b', '#c69c72'],
    ['companies', 'scene_background', '#0b1220', '#141110'],
    ['warehouses', 'floor_color', '#1f2937', '#d9c6ae'],
    ['warehouses', 'rack_color', '#f97316', '#3b2418'],
    ['trucks', 'color', '#e5e7eb', '#f5efe6'],
    ['trucks', 'color', '#fde68a', '#e8d9c5'],
  ];
  const demoColors = {
    '#3b82f6': '#c69c72', '#22c55e': '#5c3d2e', '#a855f7': '#eadbc8', '#eab308': '#3a3a3a',
    '#06b6d4': '#a0522d', '#f43f5e': '#8c7b6b', '#f8fafc': '#ffffff', '#f59e0b': '#a0522d',
  };
  for (const [from, to] of Object.entries(demoColors)) {
    swaps.push(['products', 'color', from, to]);
    db.prepare('UPDATE load_plans SET items_json = replace(items_json, ?, ?) WHERE instr(items_json, ?) > 0').run(from, to, from);
  }
  for (const [table, col, from, to] of swaps) {
    db.prepare(`UPDATE ${table} SET ${col} = ? WHERE ${col} = ?`).run(to, from);
  }
}

// node:sqlite não aceita undefined/boolean como parâmetro
const clean = (params) => params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? Number(p) : p));

export const q = {
  all: (sql, ...p) => db.prepare(sql).all(...clean(p)),
  get: (sql, ...p) => db.prepare(sql).get(...clean(p)),
  run: (sql, ...p) => db.prepare(sql).run(...clean(p)),
};

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// Só tabelas com company_id direto. Nunca interpolar entrada do usuário aqui.
const TENANT_TABLES = new Set(['warehouses', 'products', 'orders', 'trucks', 'load_plans', 'users']);

/** Busca um registro garantindo que pertence à empresa (isolamento multi-tenant). */
export function getOwned(table, id, companyId) {
  if (!TENANT_TABLES.has(table)) throw new Error(`tabela inválida: ${table}`);
  const row = q.get(`SELECT * FROM ${table} WHERE id = ? AND company_id = ?`, Number(id), companyId);
  if (!row) {
    const err = new Error('Registro não encontrado');
    err.status = 404;
    throw err;
  }
  return row;
}
