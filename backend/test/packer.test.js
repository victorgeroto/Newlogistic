import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packTruck } from '../src/lib/packer.js';
import { pickingRoute } from '../src/lib/routing.js';

const truck = { length: 100, width: 100, height: 100, max_weight: 1000 };

function noOverlap(ps) {
  for (let i = 0; i < ps.length; i++)
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], b = ps[j];
      const ov = (a0, a1, b0, b1) => a0 < b1 - 1e-6 && a1 > b0 + 1e-6;
      if (ov(a.x, a.x + a.l, b.x, b.x + b.l) && ov(a.y, a.y + a.h, b.y, b.y + b.h) && ov(a.z, a.z + a.w, b.z, b.z + b.w)) return false;
    }
  return true;
}

test('8 cubos de 50 enchem um baú de 100³', () => {
  const r = packTruck(truck, [{ name: 'cubo', length: 50, width: 50, height: 50, weight: 10, qty: 8 }]);
  assert.equal(r.stats.placedUnits, 8);
  assert.ok(Math.abs(r.stats.volumePct - 100) < 1e-6);
  assert.ok(noOverlap(r.placements));
});

test('respeita capacidade de peso', () => {
  const r = packTruck(truck, [{ name: 'pesado', length: 50, width: 50, height: 50, weight: 300, qty: 8 }]);
  assert.equal(r.stats.placedUnits, 3);
  assert.equal(r.unplaced[0].reason, 'peso');
});

test('não empilha sobre item não empilhável', () => {
  const r = packTruck(truck, [
    { name: 'frágil', length: 100, width: 100, height: 50, weight: 10, qty: 1, stackable: false },
    { name: 'caixa', length: 50, width: 50, height: 40, weight: 5, qty: 1 },
  ]);
  assert.equal(r.stats.placedUnits, 1);
});

test('rotaciona para caber', () => {
  const r = packTruck({ length: 30, width: 100, height: 30, max_weight: 100 }, [
    { name: 'barra', length: 100, width: 30, height: 30, weight: 1, qty: 1, upright: true },
  ]);
  assert.equal(r.stats.placedUnits, 1);
  assert.equal(r.placements[0].w, 100);
});

test('última parada carregada junto à cabine', () => {
  const r = packTruck({ length: 200, width: 50, height: 50, max_weight: 100 }, [
    { name: 'entrega1', length: 50, width: 50, height: 50, weight: 1, qty: 1, stop: 1 },
    { name: 'entrega2', length: 50, width: 50, height: 50, weight: 1, qty: 1, stop: 2 },
  ]);
  const p2 = r.placements.find((p) => p.name === 'entrega2');
  assert.equal(p2.x, 0);
});

test('rota de picking passa por todas as posições e volta à doca', () => {
  const wh = { aisles: 4, racks_per_aisle: 10, levels: 3, bay_width: 2, bay_depth: 1, level_height: 1.5, aisle_width: 3 };
  const stops = [
    { id: 1, aisle: 1, rack: 9, level: 1 },
    { id: 2, aisle: 3, rack: 2, level: 2 },
    { id: 3, aisle: 1, rack: 2, level: 1 },
  ];
  const r = pickingRoute(wh, stops);
  assert.equal(r.order.length, 3);
  assert.deepEqual(r.path.at(-1), r.path[0]);
  assert.ok(r.distance > 0);
});
