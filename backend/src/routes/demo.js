import { Router } from 'express';
import { q } from '../db.js';
import { canManage } from '../auth.js';
import { seedCompany } from '../lib/seed.js';

const r = Router();

r.post('/demo/seed', canManage, (req, res) => {
  res.status(201).json(seedCompany(req.companyId));
});

/** Torre de controle: tudo que o painel precisa numa única chamada. */
r.get('/dashboard', (req, res) => {
  const cid = req.companyId;
  const one = (sql) => q.get(sql, cid).n;

  const counts = {
    warehouses: one('SELECT COUNT(*) AS n FROM warehouses WHERE company_id = ?'),
    products: one('SELECT COUNT(*) AS n FROM products WHERE company_id = ?'),
    divergences: one('SELECT COUNT(*) AS n FROM products WHERE company_id = ? AND qty_counted IS NOT NULL AND qty_counted <> qty_system'),
    open_orders: one("SELECT COUNT(*) AS n FROM orders WHERE company_id = ? AND status = 'open'"),
    picked_orders: one("SELECT COUNT(*) AS n FROM orders WHERE company_id = ? AND status = 'picked'"),
    trucks: one('SELECT COUNT(*) AS n FROM trucks WHERE company_id = ?'),
    load_plans: one('SELECT COUNT(*) AS n FROM load_plans WHERE company_id = ?'),
    users: one('SELECT COUNT(*) AS n FROM users WHERE company_id = ?'),
  };

  const stockUnits = q.get('SELECT COALESCE(SUM(qty_system), 0) AS n FROM products WHERE company_id = ?', cid).n;
  const counted = q.get(
    `SELECT COUNT(*) AS total, COALESCE(SUM(qty_counted = qty_system), 0) AS ok
     FROM products WHERE company_id = ? AND qty_counted IS NOT NULL`, cid);

  // Mapa de ocupação: níveis ocupados por (rua, posição) em cada armazém
  const whs = q.all('SELECT id, name, aisles, racks_per_aisle, levels FROM warehouses WHERE company_id = ? ORDER BY id', cid);
  const cells = q.all(
    `SELECT warehouse_id, aisle, rack, COUNT(*) AS occ,
            SUM(qty_counted IS NOT NULL AND qty_counted <> qty_system) AS div
     FROM products WHERE company_id = ? GROUP BY warehouse_id, aisle, rack`, cid);
  const warehouses = whs.map((w) => {
    const grid = Array.from({ length: w.aisles }, () => Array.from({ length: w.racks_per_aisle }, () => [0, 0]));
    let occupied = 0;
    for (const c of cells) {
      if (c.warehouse_id !== w.id || c.aisle > w.aisles || c.rack > w.racks_per_aisle) continue;
      grid[c.aisle - 1][c.rack - 1] = [c.occ, c.div];
      occupied += c.occ;
    }
    return { ...w, slots: w.aisles * w.racks_per_aisle * w.levels, occupied, grid };
  });
  const totalSlots = warehouses.reduce((s, w) => s + w.slots, 0);
  const totalOccupied = warehouses.reduce((s, w) => s + w.occupied, 0);

  const categories = q.all(
    `SELECT COALESCE(category, 'Sem categoria') AS category, COUNT(*) AS products, SUM(qty_system) AS units
     FROM products WHERE company_id = ? GROUP BY 1 ORDER BY units DESC`, cid);

  const topDivergences = q.all(
    `SELECT p.id, p.warehouse_id, w.name AS warehouse, p.sku, p.name, p.aisle, p.rack, p.level,
            p.qty_system, p.qty_counted, p.qty_counted - p.qty_system AS diff
     FROM products p JOIN warehouses w ON w.id = p.warehouse_id
     WHERE p.company_id = ? AND p.qty_counted IS NOT NULL AND p.qty_counted <> p.qty_system
     ORDER BY ABS(p.qty_counted - p.qty_system) DESC LIMIT 6`, cid);

  const orders = q.all(
    `SELECT o.id, o.code, o.status, o.created_at, o.picked_at, o.warehouse_id, w.name AS warehouse,
            COUNT(oi.id) AS lines, COALESCE(SUM(oi.qty), 0) AS units
     FROM orders o JOIN warehouses w ON w.id = o.warehouse_id LEFT JOIN order_items oi ON oi.order_id = o.id
     WHERE o.company_id = ? GROUP BY o.id
     ORDER BY (o.status = 'open') DESC, o.created_at ASC LIMIT 8`, cid);

  const plans = q.all(
    `SELECT lp.id, lp.name, lp.created_at, t.name AS truck, lp.result_json
     FROM load_plans lp JOIN trucks t ON t.id = lp.truck_id WHERE lp.company_id = ? ORDER BY lp.created_at DESC LIMIT 6`, cid
  ).map(({ result_json, ...p }) => {
    const s = JSON.parse(result_json).stats;
    return { ...p, volumePct: s.volumePct, weightPct: s.weightPct, placed: s.placedUnits, total: s.totalUnits, warnings: s.warnings.length };
  });
  const fleetUtil = plans.length ? plans.reduce((s, p) => s + p.volumePct, 0) / plans.length : null;

  const activity = q.all(
    `SELECT * FROM (SELECT * FROM (
       SELECT 'order_created' AS type, o.code AS ref, w.name AS place, o.created_at AS at, o.warehouse_id AS link
         FROM orders o JOIN warehouses w ON w.id = o.warehouse_id WHERE o.company_id = ?1
         ORDER BY o.created_at DESC LIMIT 4
       ) UNION ALL SELECT * FROM (
       SELECT 'order_picked', o.code, w.name, o.picked_at, o.warehouse_id
         FROM orders o JOIN warehouses w ON w.id = o.warehouse_id WHERE o.company_id = ?1 AND o.picked_at IS NOT NULL
         ORDER BY o.picked_at DESC LIMIT 3
       ) UNION ALL SELECT * FROM (
       SELECT 'count', p.sku, w.name, p.counted_at, p.warehouse_id
         FROM products p JOIN warehouses w ON w.id = p.warehouse_id WHERE p.company_id = ?1 AND p.counted_at IS NOT NULL
         ORDER BY p.counted_at DESC LIMIT 3
       ) UNION ALL SELECT * FROM (
       SELECT 'plan', lp.name, t.name, lp.created_at, lp.id
         FROM load_plans lp JOIN trucks t ON t.id = lp.truck_id WHERE lp.company_id = ?1
         ORDER BY lp.created_at DESC LIMIT 3
       )
     ) ORDER BY at DESC LIMIT 10`, cid);

  res.json({
    ...counts, // compatibilidade
    counts,
    stock_units: stockUnits,
    occupancy_pct: totalSlots ? (totalOccupied / totalSlots) * 100 : null,
    inventory_accuracy_pct: counted.total ? (counted.ok / counted.total) * 100 : null,
    counted_products: counted.total,
    fleet_util_pct: fleetUtil,
    warehouses_map: warehouses,
    categories,
    top_divergences: topDivergences,
    orders,
    plans,
    activity,
    server_time: q.get("SELECT datetime('now') AS n").n,
  });
});

export default r;
