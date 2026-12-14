/**
 * Linha do tempo da simulação integrada: separação → expedição → carregamento.
 * Tudo é derivado dos dados salvos (rota de picking do pedido e plano de carga),
 * então a mesma entrada produz sempre a mesma simulação.
 */
import type { LoadPlan, Product, Warehouse } from '../api';
import { rowZ } from './WarehouseScene';

export const WALK_SPEED = 1.4;   // m/s (passo de operador com carrinho)
export const PICK_TIME = 6;      // s por parada (localizar, conferir, coletar)
export const DOCK_TIME = 8;      // s para conferência na doca

export interface Key { t: number; x: number; z: number; d: number }
export interface Stop { product: Product; qty: number; t0: number; t1: number; x: number; z: number }
export interface Timeline {
  keys: Key[];
  stops: Stop[];
  walkEnd: number;        // operador chega de volta à doca
  loadStart: number;      // início do carregamento
  loadInterval: number;   // s entre volumes
  flight: number;         // duração da animação de cada volume
  boxes: LoadPlan['placements'];
  boxStart: number[];     // instante em que cada volume começa a ir para o caminhão
  cumWeight: number[];
  total: number;
  distance: number;
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

export function stopWalkPoint(wh: Warehouse, p: Pick<Product, 'aisle' | 'rack'>) {
  return { x: (p.rack - 1) * wh.bay_width + wh.bay_width / 2, z: rowZ(wh, p.aisle) + wh.bay_depth + wh.aisle_width / 2 };
}

export function buildTimeline(
  wh: Warehouse,
  path: { x: number; z: number }[],
  orderedStops: { product: Product; qty: number }[],
  plan: LoadPlan | null,
): Timeline {
  const keys: Key[] = [];
  const stops: Stop[] = [];
  let t = 0;
  let d = 0;
  let next = 0;
  const targets = orderedStops.map((s) => ({ ...s, ...stopWalkPoint(wh, s.product) }));

  path.forEach((p, i) => {
    if (i > 0) {
      const prev = path[i - 1];
      const seg = Math.hypot(p.x - prev.x, p.z - prev.z);
      t += seg / WALK_SPEED;
      d += seg;
    }
    keys.push({ t, x: p.x, z: p.z, d });
    // parada de coleta quando o caminho chega ao ponto do próximo item
    while (next < targets.length && near(targets[next].x, p.x) && near(targets[next].z, p.z)) {
      const s = targets[next];
      stops.push({ product: s.product, qty: s.qty, t0: t, t1: t + PICK_TIME, x: s.x, z: s.z });
      t += PICK_TIME;
      keys.push({ t, x: p.x, z: p.z, d });
      next++;
    }
  });

  const walkEnd = t;
  const loadStart = walkEnd + DOCK_TIME;
  const boxes = plan ? [...plan.placements].sort((a, b) => a.seq - b.seq) : [];
  const n = boxes.length;
  const loadInterval = n ? Math.min(2.5, Math.max(0.35, 150 / n)) : 0;
  const flight = Math.min(2.2, Math.max(0.9, loadInterval * 3));
  const boxStart = boxes.map((_, i) => loadStart + i * loadInterval);
  const cumWeight: number[] = [];
  boxes.reduce((acc, b, i) => (cumWeight[i] = acc + b.weight), 0);
  const total = n ? boxStart[n - 1] + flight + 2 : loadStart + 2;

  return { keys, stops, walkEnd, loadStart, loadInterval, flight, boxes, boxStart, cumWeight, total, distance: d };
}

/** Posição do operador e distância percorrida no instante t. */
export function pickerAt(tl: Timeline, t: number) {
  const k = tl.keys;
  if (!k.length) return { x: 0, z: 0, d: 0, heading: 0 };
  if (t <= k[0].t) return { x: k[0].x, z: k[0].z, d: 0, heading: 0 };
  if (t >= k[k.length - 1].t) {
    const last = k[k.length - 1];
    return { x: last.x, z: last.z, d: last.d, heading: 0 };
  }
  let lo = 0, hi = k.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (k[mid].t <= t) lo = mid; else hi = mid;
  }
  const a = k[lo], b = k[hi];
  const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
  const moving = a.x !== b.x || a.z !== b.z;
  return {
    x: a.x + (b.x - a.x) * f,
    z: a.z + (b.z - a.z) * f,
    d: a.d + (b.d - a.d) * f,
    heading: moving ? Math.atan2(b.x - a.x, b.z - a.z) : NaN,
  };
}

export type Phase = 'picking' | 'dock' | 'loading' | 'done';
export function phaseAt(tl: Timeline, t: number): Phase {
  if (t < tl.walkEnd) return 'picking';
  if (t < tl.loadStart) return 'dock';
  if (t < tl.total - 2) return 'loading';
  return 'done';
}

/** Quantos volumes já estão dentro do caminhão (animação concluída). */
export function boxesLoaded(tl: Timeline, t: number) {
  let lo = 0;
  for (let i = 0; i < tl.boxStart.length; i++) if (t >= tl.boxStart[i] + tl.flight) lo = i + 1; else break;
  return lo;
}

export const fmtClock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
