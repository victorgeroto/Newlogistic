import { Router } from 'express';
import { q } from '../db.js';
import { canManage } from '../auth.js';
import { seedCompany } from '../lib/seed.js';

const r = Router();

r.post('/demo/seed', canManage, (req, res) => {
  res.status(201).json(seedCompany(req.companyId));
});

r.get('/dashboard', (req, res) => {
  const cid = req.companyId;
  const one = (sql) => q.get(sql, cid).n;
  res.json({
    warehouses: one('SELECT COUNT(*) AS n FROM warehouses WHERE company_id = ?'),
    products: one('SELECT COUNT(*) AS n FROM products WHERE company_id = ?'),
    divergences: one('SELECT COUNT(*) AS n FROM products WHERE company_id = ? AND qty_counted IS NOT NULL AND qty_counted <> qty_system'),
    open_orders: one("SELECT COUNT(*) AS n FROM orders WHERE company_id = ? AND status = 'open'"),
    trucks: one('SELECT COUNT(*) AS n FROM trucks WHERE company_id = ?'),
    load_plans: one('SELECT COUNT(*) AS n FROM load_plans WHERE company_id = ?'),
    users: one('SELECT COUNT(*) AS n FROM users WHERE company_id = ?'),
  });
});

export default r;
