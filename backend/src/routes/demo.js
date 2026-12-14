import { Router } from 'express';
import { q, tx } from '../db.js';
import { canManage } from '../auth.js';
import { packTruck } from '../lib/packer.js';

const r = Router();

const CATEGORIES = [
  ['Bebidas', '#3b82f6'], ['Limpeza', '#22c55e'], ['Higiene', '#a855f7'],
  ['Mercearia', '#eab308'], ['Eletrônicos', '#06b6d4'], ['Pet', '#f43f5e'],
];
const NAMES = {
  Bebidas: ['Água Mineral 500ml', 'Refrigerante Cola 2L', 'Suco Uva 1L', 'Energético 473ml', 'Cerveja Lata 350ml'],
  Limpeza: ['Detergente 500ml', 'Sabão em Pó 1kg', 'Desinfetante 2L', 'Amaciante 2L', 'Esponja Pack 4'],
  Higiene: ['Shampoo 400ml', 'Sabonete Pack 6', 'Creme Dental 90g', 'Papel Higiênico 12un', 'Desodorante 150ml'],
  Mercearia: ['Arroz 5kg', 'Feijão 1kg', 'Café 500g', 'Açúcar 1kg', 'Óleo de Soja 900ml'],
  Eletrônicos: ['Fone Bluetooth', 'Carregador USB-C', 'Mouse sem fio', 'Pilha AA Pack 4', 'Lâmpada LED 9W'],
  Pet: ['Ração Cães 15kg', 'Ração Gatos 3kg', 'Areia Sanitária 4kg', 'Petisco Cães', 'Shampoo Pet'],
};

// PRNG determinístico (mesma demo sempre)
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

r.post('/demo/seed', canManage, (req, res) => {
  const cid = req.companyId;
  const rand = rng(cid * 7919);
  const out = tx(() => {
    const wInfo = q.run(
      `INSERT INTO warehouses (company_id, name, aisles, racks_per_aisle, levels, bay_width, bay_depth, level_height, aisle_width)
       VALUES (?, ?, 6, 12, 4, 2.7, 1.1, 1.6, 3.2)`, cid, `CD Demo ${new Date().toLocaleDateString('pt-BR')}`);
    const wid = Number(wInfo.lastInsertRowid);

    const productIds = [];
    let n = 0;
    for (let a = 1; a <= 6; a++)
      for (let k = 1; k <= 12; k++)
        for (let l = 1; l <= 4; l++) {
          if (rand() < 0.35) continue; // posições vazias
          const [cat, col] = CATEGORIES[Math.floor(rand() * CATEGORIES.length)];
          const name = NAMES[cat][Math.floor(rand() * 5)];
          const qty = 10 + Math.floor(rand() * 290);
          const divergent = rand() < 0.07;
          const counted = divergent ? Math.max(0, qty + Math.round((rand() - 0.6) * 40)) || qty - 5 : null;
          n++;
          const info = q.run(
            `INSERT INTO products (company_id, warehouse_id, sku, name, category, aisle, rack, level, qty_system, qty_counted, counted_at, color)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? IS NULL THEN NULL ELSE datetime('now') END, ?)`,
            cid, wid, `SKU-${String(n).padStart(5, '0')}`, name, cat, a, k, l, qty, counted, counted, col);
          productIds.push(Number(info.lastInsertRowid));
        }

    for (let o = 1; o <= 3; o++) {
      const oi = q.run('INSERT INTO orders (company_id, warehouse_id, code) VALUES (?, ?, ?)', cid, wid, `PED-${1000 + o}`);
      const oid = Number(oi.lastInsertRowid);
      const chosen = new Set();
      const size = 4 + Math.floor(rand() * 6);
      while (chosen.size < size) chosen.add(productIds[Math.floor(rand() * productIds.length)]);
      for (const pid of chosen) q.run('INSERT INTO order_items (order_id, product_id, qty) VALUES (?, ?, ?)', oid, pid, 1 + Math.floor(rand() * 8));
    }

    const t1 = q.run(
      `INSERT INTO trucks (company_id, name, length, width, height, max_weight, front_axle_x, rear_axle_x, front_axle_max, rear_axle_max, color)
       VALUES (?, 'Truck Baú 8,5m', 850, 248, 260, 14000, -120, 620, 6000, 10000, '#e5e7eb')`, cid);
    q.run(
      `INSERT INTO trucks (company_id, name, length, width, height, max_weight, front_axle_x, rear_axle_x, front_axle_max, rear_axle_max, color)
       VALUES (?, 'VUC 3/4', 430, 220, 220, 3500, -90, 300, 1500, 2800, '#fde68a')`, cid);
    const truck = q.get('SELECT * FROM trucks WHERE id = ?', Number(t1.lastInsertRowid));
    const items = [
      { name: 'Palete PBR bebidas', length: 120, width: 100, height: 140, weight: 900, qty: 6, stop: 1, rotate: true, upright: true, stackable: false, color: '#3b82f6' },
      { name: 'Caixa geladeira', length: 70, width: 70, height: 180, weight: 75, qty: 4, stop: 2, rotate: true, upright: true, stackable: false, color: '#f8fafc' },
      { name: 'Caixa G', length: 60, width: 40, height: 40, weight: 18, qty: 40, stop: 2, rotate: true, upright: false, stackable: true, color: '#f59e0b' },
      { name: 'Caixa M', length: 40, width: 30, height: 30, weight: 9, qty: 60, stop: 3, rotate: true, upright: false, stackable: true, color: '#22c55e' },
      { name: 'Fardo papel', length: 50, width: 50, height: 60, weight: 12, qty: 20, stop: 3, rotate: true, upright: true, stackable: true, color: '#a855f7' },
    ];
    const result = packTruck(truck, items);
    q.run('INSERT INTO load_plans (company_id, truck_id, name, items_json, result_json) VALUES (?, ?, ?, ?, ?)',
      cid, truck.id, 'Rota Demo — 3 entregas', JSON.stringify(items), JSON.stringify(result));
    return { warehouse_id: wid, products: productIds.length };
  });
  res.status(201).json(out);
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
