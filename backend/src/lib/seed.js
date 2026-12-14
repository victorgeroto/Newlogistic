/**
 * Geração de dados de demonstração completos para UMA empresa (company_id).
 * Usado pelo botão "Gerar dados de demonstração" (API) e pelo comando `npm run seed`.
 * Determinístico: a mesma empresa gera sempre os mesmos dados.
 */
import { q, tx } from '../db.js';
import { packTruck } from './packer.js';

const CATEGORIES = [
  ['Bebidas', '#c69c72'], ['Limpeza', '#5c3d2e'], ['Higiene', '#eadbc8'],
  ['Mercearia', '#3a3a3a'], ['Eletrônicos', '#a0522d'], ['Pet', '#8c7b6b'],
];
const NAMES = {
  Bebidas: ['Água Mineral 500ml', 'Refrigerante Cola 2L', 'Suco Uva 1L', 'Energético 473ml', 'Cerveja Lata 350ml'],
  Limpeza: ['Detergente 500ml', 'Sabão em Pó 1kg', 'Desinfetante 2L', 'Amaciante 2L', 'Esponja Pack 4'],
  Higiene: ['Shampoo 400ml', 'Sabonete Pack 6', 'Creme Dental 90g', 'Papel Higiênico 12un', 'Desodorante 150ml'],
  Mercearia: ['Arroz 5kg', 'Feijão 1kg', 'Café 500g', 'Açúcar 1kg', 'Óleo de Soja 900ml'],
  Eletrônicos: ['Fone Bluetooth', 'Carregador USB-C', 'Mouse sem fio', 'Pilha AA Pack 4', 'Lâmpada LED 9W'],
  Pet: ['Ração Cães 15kg', 'Ração Gatos 3kg', 'Areia Sanitária 4kg', 'Petisco Cães', 'Shampoo Pet'],
};

const WAREHOUSES = [
  { name: 'CD São Paulo', aisles: 8, racks: 14, levels: 5, bay_width: 2.7, bay_depth: 1.1, level_height: 1.6, aisle_width: 3.2, floor: '#d9c6ae', rack: '#3b2418', fill: 0.68, orders: 6 },
  { name: 'CD Campinas', aisles: 5, racks: 10, levels: 4, bay_width: 2.4, bay_depth: 1.0, level_height: 1.5, aisle_width: 3.0, floor: '#e8d9c5', rack: '#5c3d2e', fill: 0.55, orders: 4 },
];

const TRUCKS = [
  { key: 'vuc', name: 'VUC 3/4', length: 430, width: 220, height: 220, max_weight: 3500, front_axle_x: -90, rear_axle_x: 300, front_axle_max: 1500, rear_axle_max: 2800, color: '#e8d9c5' },
  { key: 'toco', name: 'Toco Baú 6m', length: 600, width: 245, height: 250, max_weight: 6000, front_axle_x: -110, rear_axle_x: 430, front_axle_max: 2500, rear_axle_max: 4500, color: '#f5efe6' },
  { key: 'truck', name: 'Truck Baú 8,5m', length: 850, width: 248, height: 260, max_weight: 14000, front_axle_x: -120, rear_axle_x: 620, front_axle_max: 6000, rear_axle_max: 10000, color: '#f5efe6' },
  { key: 'carreta', name: 'Carreta Sider 14,6m', length: 1460, width: 248, height: 270, max_weight: 27000, front_axle_x: 120, rear_axle_x: 1250, front_axle_max: 10000, rear_axle_max: 18000, color: '#ffffff' },
];

const box = (name, length, width, height, weight, qty, stop, opts = {}) => ({
  name, length, width, height, weight, qty, stop,
  rotate: opts.rotate ?? true, upright: opts.upright ?? true, stackable: opts.stackable ?? true, color: opts.color ?? null,
});

const PLANS = [
  {
    truck: 'truck', name: 'Distribuição Zona Sul — 3 entregas',
    items: [
      box('Palete PBR bebidas', 120, 100, 140, 900, 6, 1, { stackable: false, color: '#c69c72' }),
      box('Caixa geladeira', 70, 70, 180, 75, 4, 2, { stackable: false, color: '#ffffff' }),
      box('Caixa G', 60, 40, 40, 18, 40, 2, { upright: false, color: '#a0522d' }),
      box('Caixa M', 40, 30, 30, 9, 60, 3, { upright: false, color: '#5c3d2e' }),
      box('Fardo papel', 50, 50, 60, 12, 20, 3, { color: '#eadbc8' }),
    ],
  },
  {
    truck: 'toco', name: 'Eletro — carga mista',
    items: [
      box('Máquina de lavar', 65, 65, 100, 70, 8, 1, { stackable: false, color: '#f5efe6' }),
      box('Micro-ondas', 55, 45, 35, 14, 24, 1, { color: '#3a3a3a' }),
      box('TV 55" (frágil)', 140, 20, 85, 22, 10, 2, { stackable: false, rotate: true, color: '#141110' }),
      box('Ventilador', 45, 45, 60, 6, 30, 2, { color: '#c69c72' }),
    ],
  },
  {
    truck: 'carreta', name: 'Transferência CD → Loja (paletes full)',
    items: [box('Palete mercearia', 120, 100, 150, 850, 26, 1, { stackable: false, color: '#8c7b6b' })],
  },
  {
    truck: 'vuc', name: 'E-commerce — excesso de peso (alerta)',
    items: [
      box('Caixa e-commerce P', 30, 20, 15, 4, 300, 1, { upright: false, color: '#eadbc8' }),
      box('Caixa e-commerce M', 40, 30, 25, 9, 280, 2, { upright: false, color: '#a0522d' }),
    ],
  },
];

/** Deslocamento aleatório para datetime('now', ...): "-N minutes" com N em [1, max]. */
const ago = (rand, max) => `-${1 + Math.floor(rand() * max)} minutes`;

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/**
 * @param {number} cid company_id
 * @param {(msg: string) => void} [log] callback de progresso
 */
export function seedCompany(cid, log = () => {}) {
  const rand = rng(cid * 7919);
  return tx(() => {
    const summary = { warehouses: 0, products: 0, divergences: 0, orders: 0, trucks: 0, plans: 0 };

    for (const w of WAREHOUSES) {
      const name = q.get('SELECT 1 FROM warehouses WHERE company_id = ? AND name = ?', cid, w.name) ? `${w.name} (${Date.now() % 10000})` : w.name;
      const wid = Number(q.run(
        `INSERT INTO warehouses (company_id, name, aisles, racks_per_aisle, levels, bay_width, bay_depth, level_height, aisle_width, floor_color, rack_color)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        cid, name, w.aisles, w.racks, w.levels, w.bay_width, w.bay_depth, w.level_height, w.aisle_width, w.floor, w.rack
      ).lastInsertRowid);
      summary.warehouses++;
      log(`Armazém "${name}": ${w.aisles} ruas × ${w.racks} posições × ${w.levels} níveis`);

      const productIds = [];
      let divergences = 0;
      for (let a = 1; a <= w.aisles; a++)
        for (let k = 1; k <= w.racks; k++)
          for (let l = 1; l <= w.levels; l++) {
            if (rand() > w.fill) continue;
            const [cat, col] = CATEGORIES[Math.floor(rand() * CATEGORIES.length)];
            const pname = NAMES[cat][Math.floor(rand() * 5)];
            const qty = 10 + Math.floor(rand() * 290);
            let counted = null;
            if (rand() < 0.07) {
              counted = Math.max(0, qty + Math.round((rand() - 0.6) * 40));
              if (counted === qty) counted = qty - 3;
              divergences++;
            } else if (rand() < 0.3) {
              counted = qty; // contagem cíclica que bateu com o sistema
            }
            const sku = `${wid}-${String(productIds.length + 1).padStart(5, '0')}`;
            const pid = Number(q.run(
              `INSERT INTO products (company_id, warehouse_id, sku, name, category, aisle, rack, level, qty_system, qty_counted, counted_at, color)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? IS NULL THEN NULL ELSE datetime('now', ?) END, ?)`,
              cid, wid, `SKU-${sku}`, pname, cat, a, k, l, qty, counted, counted, ago(rand, 360), col
            ).lastInsertRowid);
            productIds.push(pid);
          }
      summary.products += productIds.length;
      summary.divergences += divergences;
      log(`  ${productIds.length} produtos endereçados, ${divergences} com divergência de inventário`);

      for (let o = 1; o <= w.orders; o++) {
        // Pedidos ao longo do turno; os 2 mais antigos de cada CD já foram separados
        const createdMin = (w.orders - o) * 35 + Math.floor(rand() * 25) + 5;
        const picked = o <= 2;
        const oid = Number(q.run(
          `INSERT INTO orders (company_id, warehouse_id, code, status, created_at, picked_at)
           VALUES (?, ?, ?, ?, datetime('now', ?), CASE WHEN ? THEN datetime('now', ?) END)`,
          cid, wid, `PED-${wid}${String(o).padStart(3, '0')}`, picked ? 'picked' : 'open',
          `-${createdMin} minutes`, picked ? 1 : 0, `-${Math.max(1, createdMin - 20 - Math.floor(rand() * 10))} minutes`
        ).lastInsertRowid);
        const chosen = new Set();
        const size = Math.min(productIds.length, 4 + Math.floor(rand() * 8));
        while (chosen.size < size) chosen.add(productIds[Math.floor(rand() * productIds.length)]);
        for (const pid of chosen) q.run('INSERT INTO order_items (order_id, product_id, qty) VALUES (?, ?, ?)', oid, pid, 1 + Math.floor(rand() * 8));
        summary.orders++;
      }
      log(`  ${w.orders} pedidos de separação criados`);
    }

    const truckIds = {};
    for (const t of TRUCKS) {
      truckIds[t.key] = Number(q.run(
        `INSERT INTO trucks (company_id, name, length, width, height, max_weight, front_axle_x, rear_axle_x, front_axle_max, rear_axle_max, color)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        cid, t.name, t.length, t.width, t.height, t.max_weight, t.front_axle_x, t.rear_axle_x, t.front_axle_max, t.rear_axle_max, t.color
      ).lastInsertRowid);
      summary.trucks++;
      log(`Veículo "${t.name}": baú ${t.length}×${t.width}×${t.height} cm, ${t.max_weight.toLocaleString('pt-BR')} kg`);
    }

    for (const p of PLANS) {
      const truck = q.get('SELECT * FROM trucks WHERE id = ?', truckIds[p.truck]);
      const result = packTruck(truck, p.items);
      q.run(`INSERT INTO load_plans (company_id, truck_id, name, items_json, result_json, created_at) VALUES (?, ?, ?, ?, ?, datetime('now', ?))`,
        cid, truck.id, p.name, JSON.stringify(p.items), JSON.stringify(result), ago(rand, 240));
      summary.plans++;
      const s = result.stats;
      log(`Plano "${p.name}" (${truck.name}): ${s.placedUnits}/${s.totalUnits} volumes, ${s.volumePct.toFixed(1)}% do volume, ${s.weight.toLocaleString('pt-BR')} kg` +
        (s.warnings.length ? ` — ${s.warnings.length} alerta(s)` : ''));
    }
    return summary;
  });
}
