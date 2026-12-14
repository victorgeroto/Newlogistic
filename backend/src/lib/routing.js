/**
 * Rota de separação (picking) no CD.
 *
 * Layout (metros): cada "rua" (aisle) é uma fileira de porta-paletes ao longo de x.
 * Fileira r ocupa z ∈ [r*(D+A), r*(D+A)+D]; o corredor de acesso fica logo à frente,
 * em z = r*(D+A) + D + A/2. Há corredores transversais nas duas cabeceiras
 * (x = -CROSS e x = X + CROSS). A doca/expedição fica na cabeceira esquerda.
 */
export const CROSS = 1.5;

export function layoutSize(wh) {
  const X = wh.racks_per_aisle * wh.bay_width;
  const Z = wh.aisles * (wh.bay_depth + wh.aisle_width);
  return { X, Z };
}

export function slotPosition(wh, aisle, rack, level) {
  const rowZ = (aisle - 1) * (wh.bay_depth + wh.aisle_width);
  return {
    x: (rack - 1) * wh.bay_width + wh.bay_width / 2,
    y: (level - 1) * wh.level_height,
    z: rowZ + wh.bay_depth / 2,
    walkZ: rowZ + wh.bay_depth + wh.aisle_width / 2,
  };
}

export function depot(wh) {
  return { x: -CROSS, z: -CROSS };
}

function legDistance(a, b, X) {
  if (Math.abs(a.z - b.z) < 1e-9) return Math.abs(a.x - b.x);
  const xl = -CROSS, xr = X + CROSS;
  const viaL = Math.abs(a.x - xl) + Math.abs(b.x - xl);
  const viaR = Math.abs(a.x - xr) + Math.abs(b.x - xr);
  return Math.min(viaL, viaR) + Math.abs(a.z - b.z);
}

function legPath(a, b, X) {
  if (Math.abs(a.z - b.z) < 1e-9) return [b];
  const xl = -CROSS, xr = X + CROSS;
  const viaL = Math.abs(a.x - xl) + Math.abs(b.x - xl);
  const viaR = Math.abs(a.x - xr) + Math.abs(b.x - xr);
  const xc = viaL <= viaR ? xl : xr;
  return [{ x: xc, z: a.z }, { x: xc, z: b.z }, b];
}

/**
 * @param wh  armazém
 * @param stops  [{ id, aisle, rack, level, ... }]
 * @returns { order: stops ordenados, path: [{x,z}], distance }
 */
export function pickingRoute(wh, stops) {
  const { X } = layoutSize(wh);
  const start = depot(wh);
  const nodes = stops.map((s) => {
    const p = slotPosition(wh, s.aisle, s.rack, s.level);
    return { stop: s, x: p.x, z: p.walkZ };
  });
  if (!nodes.length) return { order: [], path: [start], distance: 0 };

  const d = (a, b) => legDistance(a, b, X);
  // Vizinho mais próximo a partir da doca
  const remaining = [...nodes];
  const tour = [];
  let cur = start;
  while (remaining.length) {
    let bi = 0;
    for (let i = 1; i < remaining.length; i++) if (d(cur, remaining[i]) < d(cur, remaining[bi])) bi = i;
    cur = remaining.splice(bi, 1)[0];
    tour.push(cur);
  }
  // 2-opt (circuito doca → ... → doca)
  const full = () => [start, ...tour, start];
  const cost = (t) => t.reduce((s, n, i) => (i ? s + d(t[i - 1], n) : 0), 0);
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 200) {
    improved = false;
    for (let i = 0; i < tour.length - 1; i++) {
      for (let k = i + 1; k < tour.length; k++) {
        const t = full();
        const a = t[i], b = t[i + 1], c = t[k + 1], e = t[k + 2];
        const delta = d(a, c) + d(b, e) - d(a, b) - d(c, e);
        if (delta < -1e-9) {
          const seg = tour.slice(i, k + 1).reverse();
          tour.splice(i, seg.length, ...seg);
          improved = true;
        }
      }
    }
  }
  const t = full();
  const path = [start];
  for (let i = 1; i < t.length; i++) path.push(...legPath(t[i - 1], t[i], X));
  return { order: tour.map((n) => n.stop), path, distance: cost(t) };
}
