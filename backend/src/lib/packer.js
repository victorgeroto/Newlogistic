/**
 * CargoFit — heurística de empacotamento 3D (extreme points + first fit).
 *
 * Unidades: cm e kg. Eixos do baú:
 *   x = comprimento (0 = parede da cabine, L = porta traseira)
 *   y = altura (0 = assoalho)
 *   z = largura (0 = lado esquerdo)
 *
 * Regras consideradas:
 *  - caixa inteira dentro do baú, sem sobreposição
 *  - peso total ≤ capacidade do veículo
 *  - apoio mínimo (padrão 75% da base apoiada)
 *  - itens "não empilháveis" não recebem nada por cima
 *  - item não pode pesar mais que 2x a caixa que o sustenta
 *  - rotação: livre, só no eixo vertical ("este lado para cima") ou proibida
 *  - multi-entrega: a última parada é carregada primeiro (fica junto à cabine)
 *  - distribuição de carga por eixo (se as posições dos eixos forem informadas)
 */
const EPS = 1e-6;
export const MAX_UNITS = 1500;

function orientations(u) {
  const { l, w, h } = u;
  let list;
  if (!u.rotate) list = [[l, w, h]];
  else if (u.upright) list = [[l, w, h], [w, l, h]];
  else list = [[l, w, h], [w, l, h], [l, h, w], [h, l, w], [w, h, l], [h, w, l]];
  const seen = new Set();
  return list
    .filter((d) => {
      const k = d.join('x');
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map(([l, w, h]) => ({ l, w, h }));
}

const overlaps = (a0, a1, b0, b1) => a0 < b1 - EPS && a1 > b0 + EPS;

function collides(b, placed) {
  for (const p of placed) {
    if (
      overlaps(b.x, b.x + b.l, p.x, p.x + p.l) &&
      overlaps(b.y, b.y + b.h, p.y, p.y + p.h) &&
      overlaps(b.z, b.z + b.w, p.z, p.z + p.w)
    )
      return true;
  }
  return false;
}

function supported(b, placed, minRatio) {
  if (b.y < EPS) return true;
  let area = 0;
  for (const p of placed) {
    if (Math.abs(p.y + p.h - b.y) > EPS) continue;
    const ox = Math.min(b.x + b.l, p.x + p.l) - Math.max(b.x, p.x);
    const oz = Math.min(b.z + b.w, p.z + p.w) - Math.max(b.z, p.z);
    if (ox <= EPS || oz <= EPS) continue;
    if (!p.stackable) return false;
    if (b.weight > p.weight * 2 + EPS) return false;
    area += ox * oz;
  }
  return area >= minRatio * b.l * b.w - EPS;
}

const insideBox = (pt, b) =>
  pt.x >= b.x - EPS && pt.x < b.x + b.l - EPS &&
  pt.y >= b.y - EPS && pt.y < b.y + b.h - EPS &&
  pt.z >= b.z - EPS && pt.z < b.z + b.w - EPS;

/** Projeta um ponto "flutuante" para baixo até o topo da caixa mais alta abaixo dele (ou o chão). */
function dropPoint(pt, placed) {
  let y = 0;
  for (const p of placed) {
    const top = p.y + p.h;
    if (top > pt.y + EPS || top <= y) continue;
    if (pt.x >= p.x - EPS && pt.x < p.x + p.l - EPS && pt.z >= p.z - EPS && pt.z < p.z + p.w - EPS) y = top;
  }
  return { x: pt.x, y, z: pt.z };
}

export function validateTruck(t) {
  for (const k of ['length', 'width', 'height', 'max_weight']) {
    if (!(Number(t[k]) > 0)) throw new RangeError(`Veículo: "${k}" deve ser > 0`);
  }
}

export function packTruck(truck, items, { minSupport = 0.75 } = {}) {
  validateTruck(truck);
  const L = Number(truck.length), W = Number(truck.width), H = Number(truck.height);
  const maxWeight = Number(truck.max_weight);

  const units = [];
  items.forEach((it, idx) => {
    for (let i = 0; i < it.qty; i++) {
      units.push({
        item: idx,
        name: it.name,
        l: it.length, w: it.width, h: it.height,
        weight: it.weight,
        rotate: it.rotate !== false,
        upright: it.upright !== false,
        stackable: it.stackable !== false,
        stop: it.stop || 1,
        color: it.color || null,
      });
      if (units.length > MAX_UNITS) throw new RangeError(`Máximo de ${MAX_UNITS} volumes por plano`);
    }
  });

  // Última entrega primeiro; depois maiores bases, mais altas e mais pesadas.
  units.sort(
    (a, b) =>
      b.stop - a.stop ||
      b.l * b.w - a.l * a.w ||
      b.h - a.h ||
      b.weight - a.weight
  );

  let points = [{ x: 0, y: 0, z: 0 }];
  const placed = [];
  const unplaced = new Map();
  let weight = 0;
  const miss = (u, reason) => {
    const key = `${u.item}|${reason}`;
    const cur = unplaced.get(key) || { item: u.item, name: u.name, reason, count: 0 };
    cur.count++;
    unplaced.set(key, cur);
  };

  for (const u of units) {
    if (weight + u.weight > maxWeight + EPS) {
      miss(u, 'peso');
      continue;
    }
    const ors = orientations(u);
    let best = null;
    for (const p of points) {
      for (const o of ors) {
        if (p.x + o.l > L + EPS || p.y + o.h > H + EPS || p.z + o.w > W + EPS) continue;
        const b = { x: p.x, y: p.y, z: p.z, ...o, weight: u.weight, stackable: u.stackable };
        if (collides(b, placed) || !supported(b, placed, minSupport)) continue;
        if (!best || o.l < best.l - EPS || (Math.abs(o.l - best.l) < EPS && o.h < best.h)) best = b;
      }
      if (best) break;
    }
    if (!best) {
      miss(u, 'espaço');
      continue;
    }
    const box = { ...best, item: u.item, name: u.name, stop: u.stop, color: u.color, seq: placed.length + 1 };
    placed.push(box);
    weight += u.weight;

    const candidates = [
      { x: box.x + box.l, y: box.y, z: box.z },
      { x: box.x, y: box.y + box.h, z: box.z },
      { x: box.x, y: box.y, z: box.z + box.w },
    ];
    for (const c of [...candidates]) if (c.y > EPS) candidates.push(dropPoint(c, placed));

    points = points.filter((p) => !insideBox(p, box));
    for (const c of candidates) {
      if (c.x >= L - EPS || c.y >= H - EPS || c.z >= W - EPS) continue;
      if (placed.some((p) => insideBox(c, p))) continue;
      if (points.some((p) => Math.abs(p.x - c.x) < EPS && Math.abs(p.y - c.y) < EPS && Math.abs(p.z - c.z) < EPS)) continue;
      points.push(c);
    }
    points.sort((a, b) => a.x - b.x || a.y - b.y || a.z - b.z);
  }

  return { placements: placed.map(({ stackable, ...p }) => p), unplaced: [...unplaced.values()], stats: computeStats(truck, placed, units.length) };
}

function computeStats(truck, placed, totalUnits) {
  const L = Number(truck.length), W = Number(truck.width), H = Number(truck.height);
  const volume = L * W * H;
  let used = 0, weight = 0, mx = 0, my = 0, mz = 0, maxX = 0;
  for (const p of placed) {
    used += p.l * p.w * p.h;
    weight += p.weight;
    mx += p.weight * (p.x + p.l / 2);
    my += p.weight * (p.y + p.h / 2);
    mz += p.weight * (p.z + p.w / 2);
    maxX = Math.max(maxX, p.x + p.l);
  }
  const cog = weight > 0 ? { x: mx / weight, y: my / weight, z: mz / weight } : null;
  const warnings = [];
  const stats = {
    totalUnits,
    placedUnits: placed.length,
    volumeUsed: used,
    volumePct: (used / volume) * 100,
    weight,
    weightPct: (weight / Number(truck.max_weight)) * 100,
    loadLength: maxX,
    cog,
    axles: null,
    warnings,
  };
  if (cog) {
    const latOffset = ((cog.z - W / 2) / W) * 100;
    stats.cogLateralOffsetPct = latOffset;
    if (Math.abs(latOffset) > 10) warnings.push(`Centro de gravidade deslocado ${latOffset.toFixed(1)}% para o lado — risco de tombamento.`);
    if (cog.y > H * 0.6) warnings.push('Centro de gravidade alto — coloque itens pesados embaixo.');
  }
  const fa = truck.front_axle_x, ra = truck.rear_axle_x;
  if (cog && fa != null && ra != null && ra > fa) {
    const rear = (weight * (cog.x - fa)) / (ra - fa);
    const front = weight - rear;
    stats.axles = { front, rear };
    if (front < 0 || rear < 0) warnings.push('Carga fora do entre-eixos — um eixo está sendo aliviado (risco de perda de dirigibilidade).');
    if (truck.front_axle_max && front > truck.front_axle_max)
      warnings.push(`Eixo dianteiro com ${front.toFixed(0)} kg de carga (limite ${truck.front_axle_max} kg).`);
    if (truck.rear_axle_max && rear > truck.rear_axle_max)
      warnings.push(`Eixo traseiro com ${rear.toFixed(0)} kg de carga (limite ${truck.rear_axle_max} kg).`);
  }
  if (placed.length < totalUnits) warnings.push(`${totalUnits - placed.length} volume(s) não couberam.`);
  return stats;
}
