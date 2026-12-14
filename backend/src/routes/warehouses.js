import { Router } from 'express';
import { q, tx, getOwned } from '../db.js';
import { canManage } from '../auth.js';
import { HttpError, bad, str, num, color, pick, likeEscape } from '../lib/http.js';
import { pickingRoute } from '../lib/routing.js';

const r = Router();

const whSpec = {
  name: (v, k) => str(v, k, { max: 120 }),
  aisles: (v, k) => num(v, k, { min: 1, max: 60, int: true }),
  racks_per_aisle: (v, k) => num(v, k, { min: 1, max: 100, int: true }),
  levels: (v, k) => num(v, k, { min: 1, max: 12, int: true }),
  bay_width: (v, k) => num(v, k, { min: 0.5, max: 10 }),
  bay_depth: (v, k) => num(v, k, { min: 0.3, max: 5 }),
  level_height: (v, k) => num(v, k, { min: 0.3, max: 5 }),
  aisle_width: (v, k) => num(v, k, { min: 1, max: 10 }),
  floor_color: (v, k) => color(v, k, { optional: false }),
  rack_color: (v, k) => color(v, k, { optional: false }),
};

const productSpec = {
  sku: (v, k) => str(v, k, { max: 60 }),
  name: (v, k) => str(v, k, { max: 160 }),
  category: (v, k) => str(v, k, { max: 60, optional: true }),
  aisle: (v, k) => num(v, k, { min: 1, int: true }),
  rack: (v, k) => num(v, k, { min: 1, int: true }),
  level: (v, k) => num(v, k, { min: 1, int: true }),
  qty_system: (v, k) => num(v, k, { min: 0, max: 1e9, int: true }),
  color: (v, k) => color(v, k),
};

function checkSlot(wh, p) {
  if (p.aisle > wh.aisles || p.rack > wh.racks_per_aisle || p.level > wh.levels)
    throw bad(`Posição fora do layout (máx. rua ${wh.aisles}, posição ${wh.racks_per_aisle}, nível ${wh.levels})`);
}

function whWithStats(id) {
  return q.get(
    `SELECT w.*,
       (SELECT COUNT(*) FROM products p WHERE p.warehouse_id = w.id) AS product_count,
       (SELECT COUNT(*) FROM products p WHERE p.warehouse_id = w.id AND p.qty_counted IS NOT NULL AND p.qty_counted <> p.qty_system) AS divergences,
       (SELECT COUNT(*) FROM orders o WHERE o.warehouse_id = w.id AND o.status = 'open') AS open_orders
     FROM warehouses w WHERE w.id = ?`, id);
}

function insertUpdate(table, data, id) {
  const keys = Object.keys(data);
  if (!keys.length) return;
  q.run(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => data[k]), id);
}

// ---------- Armazéns ----------
r.get('/warehouses', (req, res) => {
  const ids = q.all('SELECT id FROM warehouses WHERE company_id = ? ORDER BY id', req.companyId);
  res.json(ids.map((w) => whWithStats(w.id)));
});

r.post('/warehouses', canManage, (req, res) => {
  const d = pick({ bay_width: 2.7, bay_depth: 1.1, level_height: 1.5, aisle_width: 3, floor_color: '#d9c6ae', rack_color: '#3b2418', ...req.body }, whSpec);
  for (const k of ['name', 'aisles', 'racks_per_aisle', 'levels']) if (d[k] == null) throw bad(`Campo "${k}" é obrigatório`);
  const keys = Object.keys(d);
  const info = q.run(
    `INSERT INTO warehouses (company_id, ${keys.join(', ')}) VALUES (?, ${keys.map(() => '?').join(', ')})`,
    req.companyId, ...keys.map((k) => d[k])
  );
  res.status(201).json(whWithStats(Number(info.lastInsertRowid)));
});

r.get('/warehouses/:id', (req, res) => {
  const wh = getOwned('warehouses', req.params.id, req.companyId);
  const products = q.all('SELECT * FROM products WHERE warehouse_id = ? ORDER BY aisle, rack, level', wh.id);
  res.json({ ...whWithStats(wh.id), products });
});

r.put('/warehouses/:id', canManage, (req, res) => {
  const wh = getOwned('warehouses', req.params.id, req.companyId);
  const d = pick(req.body, whSpec);
  const next = { ...wh, ...d };
  const out = q.get(
    'SELECT COUNT(*) AS n FROM products WHERE warehouse_id = ? AND (aisle > ? OR rack > ? OR level > ?)',
    wh.id, next.aisles, next.racks_per_aisle, next.levels
  );
  if (out.n > 0) throw bad(`${out.n} produto(s) ficariam fora do novo layout. Realoque-os antes de reduzir.`);
  insertUpdate('warehouses', d, wh.id);
  res.json(whWithStats(wh.id));
});

r.delete('/warehouses/:id', canManage, (req, res) => {
  const wh = getOwned('warehouses', req.params.id, req.companyId);
  q.run('DELETE FROM warehouses WHERE id = ?', wh.id);
  res.status(204).end();
});

// ---------- Produtos ----------
r.get('/warehouses/:id/search', (req, res) => {
  const wh = getOwned('warehouses', req.params.id, req.companyId);
  const term = `%${likeEscape(String(req.query.q || '').trim().slice(0, 100))}%`;
  res.json(q.all(
    "SELECT * FROM products WHERE warehouse_id = ? AND (sku LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\') ORDER BY name LIMIT 50",
    wh.id, term, term
  ));
});

r.post('/warehouses/:id/products', (req, res) => {
  const wh = getOwned('warehouses', req.params.id, req.companyId);
  const d = pick({ qty_system: 0, ...req.body }, productSpec);
  for (const k of ['sku', 'name', 'aisle', 'rack', 'level']) if (d[k] == null) throw bad(`Campo "${k}" é obrigatório`);
  checkSlot(wh, d);
  const keys = Object.keys(d);
  const info = q.run(
    `INSERT INTO products (company_id, warehouse_id, ${keys.join(', ')}) VALUES (?, ?, ${keys.map(() => '?').join(', ')})`,
    req.companyId, wh.id, ...keys.map((k) => d[k])
  );
  res.status(201).json(q.get('SELECT * FROM products WHERE id = ?', Number(info.lastInsertRowid)));
});

r.put('/products/:pid', (req, res) => {
  const p = getOwned('products', req.params.pid, req.companyId);
  const wh = q.get('SELECT * FROM warehouses WHERE id = ?', p.warehouse_id);
  const d = pick(req.body, productSpec);
  checkSlot(wh, { ...p, ...d });
  insertUpdate('products', d, p.id);
  res.json(q.get('SELECT * FROM products WHERE id = ?', p.id));
});

r.delete('/products/:pid', canManage, (req, res) => {
  const p = getOwned('products', req.params.pid, req.companyId);
  q.run('DELETE FROM products WHERE id = ?', p.id);
  res.status(204).end();
});

/** Contagem física (inventário). Divergência = contado ≠ sistema. */
r.post('/products/:pid/count', (req, res) => {
  const p = getOwned('products', req.params.pid, req.companyId);
  const counted = num(req.body.qty_counted, 'qty_counted', { min: 0, max: 1e9, int: true });
  q.run("UPDATE products SET qty_counted = ?, counted_at = datetime('now') WHERE id = ?", counted, p.id);
  res.json(q.get('SELECT * FROM products WHERE id = ?', p.id));
});

/** Ajuste de estoque: o sistema assume a quantidade contada. */
r.post('/products/:pid/reconcile', canManage, (req, res) => {
  const p = getOwned('products', req.params.pid, req.companyId);
  if (p.qty_counted == null) throw bad('Produto sem contagem registrada');
  q.run('UPDATE products SET qty_system = qty_counted, qty_counted = NULL, counted_at = NULL WHERE id = ?', p.id);
  res.json(q.get('SELECT * FROM products WHERE id = ?', p.id));
});

// ---------- Pedidos / Picking ----------
function orderFull(id) {
  const o = q.get('SELECT * FROM orders WHERE id = ?', id);
  o.items = q.all(
    `SELECT oi.id, oi.qty, p.id AS product_id, p.sku, p.name, p.aisle, p.rack, p.level, p.qty_system
     FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?`, id);
  return o;
}

r.get('/warehouses/:id/orders', (req, res) => {
  const wh = getOwned('warehouses', req.params.id, req.companyId);
  const rows = q.all('SELECT id FROM orders WHERE warehouse_id = ? ORDER BY status, id DESC', wh.id);
  res.json(rows.map((o) => orderFull(o.id)));
});

r.post('/warehouses/:id/orders', (req, res) => {
  const wh = getOwned('warehouses', req.params.id, req.companyId);
  const code = str(req.body.code, 'code', { max: 40 });
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length || items.length > 200) throw bad('Informe de 1 a 200 itens');
  const parsed = items.map((it, i) => {
    const pid = num(it.product_id, `items[${i}].product_id`, { int: true });
    const qty = num(it.qty, `items[${i}].qty`, { min: 1, max: 1e6, int: true });
    const p = q.get('SELECT id FROM products WHERE id = ? AND warehouse_id = ?', pid, wh.id);
    if (!p) throw bad(`Produto ${pid} não pertence a este armazém`);
    return { pid, qty };
  });
  const id = tx(() => {
    const info = q.run('INSERT INTO orders (company_id, warehouse_id, code) VALUES (?, ?, ?)', req.companyId, wh.id, code);
    const oid = Number(info.lastInsertRowid);
    for (const it of parsed) q.run('INSERT INTO order_items (order_id, product_id, qty) VALUES (?, ?, ?)', oid, it.pid, it.qty);
    return oid;
  });
  res.status(201).json(orderFull(id));
});

r.get('/orders/:oid/route', (req, res) => {
  const o = getOwned('orders', req.params.oid, req.companyId);
  const wh = q.get('SELECT * FROM warehouses WHERE id = ?', o.warehouse_id);
  const full = orderFull(o.id);
  const route = pickingRoute(wh, full.items.map((it) => ({ ...it, id: it.product_id })));
  res.json({ order: full, stops: route.order, path: route.path, distance: route.distance });
});

r.post('/orders/:oid/pick', (req, res) => {
  const o = getOwned('orders', req.params.oid, req.companyId);
  if (o.status !== 'open') throw bad('Pedido já separado');
  const full = orderFull(o.id);
  const short = full.items.filter((it) => it.qty > it.qty_system);
  if (short.length) throw new HttpError(409, `Estoque insuficiente: ${short.map((s) => s.sku).join(', ')}`);
  tx(() => {
    for (const it of full.items) q.run('UPDATE products SET qty_system = qty_system - ? WHERE id = ?', it.qty, it.product_id);
    q.run("UPDATE orders SET status = 'picked', picked_at = datetime('now') WHERE id = ?", o.id);
  });
  res.json(orderFull(o.id));
});

r.delete('/orders/:oid', canManage, (req, res) => {
  const o = getOwned('orders', req.params.oid, req.companyId);
  q.run('DELETE FROM orders WHERE id = ?', o.id);
  res.status(204).end();
});

export default r;
