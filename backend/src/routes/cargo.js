import { Router } from 'express';
import { q, getOwned } from '../db.js';
import { canManage } from '../auth.js';
import { bad, str, num, color, pick } from '../lib/http.js';
import { packTruck } from '../lib/packer.js';

const r = Router();

const truckSpec = {
  name: (v, k) => str(v, k, { max: 120 }),
  length: (v, k) => num(v, k, { min: 50, max: 3000 }),
  width: (v, k) => num(v, k, { min: 50, max: 400 }),
  height: (v, k) => num(v, k, { min: 50, max: 500 }),
  max_weight: (v, k) => num(v, k, { min: 1, max: 100000 }),
  front_axle_x: (v, k) => num(v, k, { min: -1000, max: 3000, optional: true }),
  rear_axle_x: (v, k) => num(v, k, { min: -1000, max: 3000, optional: true }),
  front_axle_max: (v, k) => num(v, k, { min: 0, max: 100000, optional: true }),
  rear_axle_max: (v, k) => num(v, k, { min: 0, max: 100000, optional: true }),
  color: (v, k) => color(v, k, { optional: false }),
};

// ---------- Veículos ----------
r.get('/trucks', (req, res) => {
  res.json(q.all('SELECT * FROM trucks WHERE company_id = ? ORDER BY id', req.companyId));
});

r.post('/trucks', canManage, (req, res) => {
  const d = pick(req.body, truckSpec);
  for (const k of ['name', 'length', 'width', 'height', 'max_weight']) if (d[k] == null) throw bad(`Campo "${k}" é obrigatório`);
  const keys = Object.keys(d);
  const info = q.run(
    `INSERT INTO trucks (company_id, ${keys.join(', ')}) VALUES (?, ${keys.map(() => '?').join(', ')})`,
    req.companyId, ...keys.map((k) => d[k])
  );
  res.status(201).json(q.get('SELECT * FROM trucks WHERE id = ?', Number(info.lastInsertRowid)));
});

r.put('/trucks/:id', canManage, (req, res) => {
  const t = getOwned('trucks', req.params.id, req.companyId);
  const d = pick(req.body, truckSpec);
  const keys = Object.keys(d);
  if (keys.length) q.run(`UPDATE trucks SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => d[k]), t.id);
  res.json(q.get('SELECT * FROM trucks WHERE id = ?', t.id));
});

r.delete('/trucks/:id', canManage, (req, res) => {
  const t = getOwned('trucks', req.params.id, req.companyId);
  q.run('DELETE FROM trucks WHERE id = ?', t.id);
  res.status(204).end();
});

// ---------- Planos de carga ----------
function parseItems(items) {
  if (!Array.isArray(items) || !items.length || items.length > 200) throw bad('Informe de 1 a 200 tipos de volume');
  return items.map((it, i) => ({
    name: str(it.name, `items[${i}].name`, { max: 120 }),
    length: num(it.length, `items[${i}].length`, { min: 1, max: 3000 }),
    width: num(it.width, `items[${i}].width`, { min: 1, max: 400 }),
    height: num(it.height, `items[${i}].height`, { min: 1, max: 500 }),
    weight: num(it.weight, `items[${i}].weight`, { min: 0, max: 50000 }),
    qty: num(it.qty, `items[${i}].qty`, { min: 1, max: 1500, int: true }),
    stop: num(it.stop ?? 1, `items[${i}].stop`, { min: 1, max: 50, int: true }),
    rotate: it.rotate !== false,
    upright: it.upright !== false,
    stackable: it.stackable !== false,
    color: color(it.color, `items[${i}].color`),
  }));
}

function runPlan(truck, items) {
  try {
    return packTruck(truck, items);
  } catch (e) {
    if (e instanceof RangeError) throw bad(e.message);
    throw e;
  }
}

r.get('/load-plans', (req, res) => {
  const rows = q.all(
    `SELECT lp.id, lp.name, lp.created_at, lp.truck_id, t.name AS truck_name, lp.result_json
     FROM load_plans lp JOIN trucks t ON t.id = lp.truck_id WHERE lp.company_id = ? ORDER BY lp.id DESC`, req.companyId);
  res.json(rows.map(({ result_json, ...row }) => ({ ...row, stats: JSON.parse(result_json).stats })));
});

/** Simula sem salvar. */
r.post('/load-plans/preview', (req, res) => {
  const truck = getOwned('trucks', req.body.truck_id, req.companyId);
  res.json({ truck, ...runPlan(truck, parseItems(req.body.items)) });
});

r.post('/load-plans', (req, res) => {
  const truck = getOwned('trucks', req.body.truck_id, req.companyId);
  const name = str(req.body.name, 'name', { max: 120 });
  const items = parseItems(req.body.items);
  const result = runPlan(truck, items);
  const info = q.run(
    'INSERT INTO load_plans (company_id, truck_id, name, items_json, result_json) VALUES (?, ?, ?, ?, ?)',
    req.companyId, truck.id, name, JSON.stringify(items), JSON.stringify(result)
  );
  res.status(201).json({ id: Number(info.lastInsertRowid), name, truck, items, ...result });
});

r.get('/load-plans/:id', (req, res) => {
  const lp = getOwned('load_plans', req.params.id, req.companyId);
  const truck = q.get('SELECT * FROM trucks WHERE id = ?', lp.truck_id);
  res.json({ id: lp.id, name: lp.name, created_at: lp.created_at, truck, items: JSON.parse(lp.items_json), ...JSON.parse(lp.result_json) });
});

r.delete('/load-plans/:id', (req, res) => {
  const lp = getOwned('load_plans', req.params.id, req.companyId);
  q.run('DELETE FROM load_plans WHERE id = ?', lp.id);
  res.status(204).end();
});

export default r;
