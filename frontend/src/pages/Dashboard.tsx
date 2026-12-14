import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, canManage, useSession } from '../api';
import { Icon, Svg } from '../components/icons';

/* ---------- Tipos da resposta /dashboard ---------- */
interface WhMap { id: number; name: string; aisles: number; racks_per_aisle: number; levels: number; slots: number; occupied: number; grid: [number, number][][] }
interface DashOrder { id: number; code: string; status: 'open' | 'picked'; created_at: string; picked_at: string | null; warehouse_id: number; warehouse: string; lines: number; units: number }
interface DashPlan { id: number; name: string; truck: string; created_at: string; volumePct: number; weightPct: number; placed: number; total: number; warnings: number }
interface DashDiv { id: number; warehouse_id: number; warehouse: string; sku: string; name: string; aisle: number; rack: number; level: number; qty_system: number; qty_counted: number; diff: number }
interface Activity { type: 'order_created' | 'order_picked' | 'count' | 'plan'; ref: string; place: string; at: string; link: number }
interface Dash {
  counts: Record<'warehouses' | 'products' | 'divergences' | 'open_orders' | 'picked_orders' | 'trucks' | 'load_plans' | 'users', number>;
  stock_units: number; occupancy_pct: number | null; inventory_accuracy_pct: number | null; counted_products: number; fleet_util_pct: number | null;
  warehouses_map: WhMap[]; categories: { category: string; products: number; units: number }[];
  top_divergences: DashDiv[]; orders: DashOrder[]; plans: DashPlan[]; activity: Activity[]; server_time: string;
}

/* ---------- Utilidades ---------- */
const nf = new Intl.NumberFormat('pt-BR');
const pf = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: v < 100 ? 1 : 0 })}%`;
const utc = (s: string) => new Date(s.replace(' ', 'T') + 'Z');

function ago(s: string, now: number) {
  const m = Math.max(0, Math.round((now - utc(s).getTime()) / 60000));
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `há ${h} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `há ${Math.floor(h / 24)} d`;
}

/** Anima um número de 0 (ou do valor anterior) até o alvo. */
function useCountUp(target: number, ms = 900) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      setV(a + (target - a) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/** Monta com 0 e anima até o valor real (barras crescem ao aparecer). */
function useGrow() {
  const [on, setOn] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(id); }, []);
  return on;
}

/* Rampa sequencial (um tom, claro → escuro) para ocupação */
const RAMP = ['#f4ede4', '#e6d3bb', '#d0ad86', '#ad8158', '#7d5638', '#4a2f1f'];

/* ---------- Peças ---------- */
function Card({ title, sub, action, children, className = '', style }: {
  title: string; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; style?: CSSProperties;
}) {
  return (
    <section className={`dcard ${className}`} style={style}>
      <header className="dcard-head">
        <div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>
        {action}
      </header>
      {children}
    </section>
  );
}

function Kpi({ label, value, format, sub, pct, i }: {
  label: string; value: number | null; format: (v: number) => string; sub?: ReactNode; pct?: number | null; i: number;
}) {
  const v = useCountUp(value ?? 0);
  const grow = useGrow();
  return (
    <div className="kpi" style={{ '--i': i } as CSSProperties}>
      <span className="kpi-label">{label}</span>
      <b className="kpi-value">{value == null ? '—' : format(v)}</b>
      {pct != null && <div className="kpi-meter"><div style={{ width: grow ? `${Math.min(100, pct)}%` : 0 }} /></div>}
      {sub && <span className="kpi-sub">{sub}</span>}
    </div>
  );
}

function Heatmap({ maps }: { maps: WhMap[] }) {
  const nav = useNavigate();
  const [sel, setSel] = useState(0);
  const [tip, setTip] = useState<{ x: number; y: number; a: number; r: number; occ: number; div: number } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const w = maps[Math.min(sel, maps.length - 1)];
  if (!w) return null;
  const pct = w.slots ? (w.occupied / w.slots) * 100 : 0;
  const shade = (occ: number) => RAMP[occ === 0 ? 0 : 1 + Math.min(RAMP.length - 2, Math.floor(((occ / w.levels) * (RAMP.length - 1)) - 0.0001))];

  return (
    <Card
      title="Mapa de ocupação"
      sub={<>Níveis ocupados por posição · <b>{pf(pct)}</b> de {nf.format(w.slots)} endereços</>}
      className="span-8"
      action={maps.length > 1 && (
        <div className="seg" role="tablist">
          {maps.map((m, i) => <button key={m.id} className={i === sel ? 'on' : ''} onClick={() => setSel(i)} role="tab" aria-selected={i === sel}>{m.name}</button>)}
        </div>
      )}
    >
      <div className="heat-wrap" ref={wrap} onMouseLeave={() => setTip(null)}>
        <div className="heat" style={{ gridTemplateColumns: `28px repeat(${w.racks_per_aisle}, minmax(14px, 1fr))` }} key={w.id}>
          <span />
          {Array.from({ length: w.racks_per_aisle }, (_, k) => <span key={k} className="heat-col">{(k + 1) % 2 === 1 ? k + 1 : ''}</span>)}
          {w.grid.map((row, a) => (
            <div className="heat-row" key={a} style={{ display: 'contents' }}>
              <span className="heat-rowlabel">R{a + 1}</span>
              {row.map(([occ, div], r) => (
                <button
                  key={r}
                  className={`heat-cell ${div ? 'has-div' : ''}`}
                  style={{ background: shade(occ), animationDelay: `${(a * row.length + r) * 4}ms` }}
                  aria-label={`Rua ${a + 1}, posição ${r + 1}: ${occ} de ${w.levels} níveis ocupados${div ? `, ${div} divergência(s)` : ''}`}
                  onMouseEnter={(e) => {
                    const box = wrap.current!.getBoundingClientRect();
                    const c = e.currentTarget.getBoundingClientRect();
                    setTip({ x: c.left - box.left + c.width / 2, y: c.top - box.top, a: a + 1, r: r + 1, occ, div });
                  }}
                  onFocus={(e) => {
                    const box = wrap.current!.getBoundingClientRect();
                    const c = e.currentTarget.getBoundingClientRect();
                    setTip({ x: c.left - box.left + c.width / 2, y: c.top - box.top, a: a + 1, r: r + 1, occ, div });
                  }}
                  onClick={() => nav(`/cd/${w.id}`)}
                />
              ))}
            </div>
          ))}
        </div>
        {tip && (
          <div className="tip" style={{ left: tip.x, top: tip.y }}>
            <b>Rua {tip.a} · Posição {tip.r}</b>
            <span>{tip.occ} de {w.levels} níveis ocupados</span>
            {tip.div > 0 && <span className="tip-alert"><Svg size={12}>{Icon.alert}</Svg> {tip.div} divergência{tip.div > 1 ? 's' : ''}</span>}
          </div>
        )}
      </div>
      <footer className="heat-legend">
        <span>vazio</span>
        <span className="ramp">{RAMP.map((c) => <i key={c} style={{ background: c }} />)}</span>
        <span>cheio ({w.levels} níveis)</span>
        <span className="legend-div"><i /> com divergência</span>
        <Link to={`/cd/${w.id}`} className="dlink">Abrir em 3D <Svg size={14}>{Icon.arrowRight}</Svg></Link>
      </footer>
    </Card>
  );
}

const ACT: Record<Activity['type'], { icon: ReactNode; text: (a: Activity) => ReactNode; to: (a: Activity) => string }> = {
  order_created: { icon: Icon.clipboard, text: (a) => <>Pedido <b>{a.ref}</b> entrou na fila · {a.place}</>, to: (a) => `/cd/${a.link}` },
  order_picked: { icon: Icon.check, text: (a) => <>Pedido <b>{a.ref}</b> separado · {a.place}</>, to: (a) => `/cd/${a.link}` },
  count: { icon: Icon.box, text: (a) => <>Contagem de <b>{a.ref}</b> · {a.place}</>, to: (a) => `/cd/${a.link}` },
  plan: { icon: Icon.truck, text: (a) => <>Plano <b>{a.ref}</b> · {a.place}</>, to: (a) => `/cargo/plano/${a.link}` },
};

function Bar({ pct, tone = 'brand', label }: { pct: number; tone?: 'brand' | 'alert'; label?: string }) {
  const grow = useGrow();
  return (
    <div className={`bar tone-${tone}`} title={label}>
      <div style={{ width: grow ? `${Math.max(1.5, Math.min(100, pct))}%` : 0 }} />
    </div>
  );
}

/* ---------- Página ---------- */
export default function Dashboard() {
  const { user, company } = useSession();
  const nav = useNavigate();
  const [d, setD] = useState<Dash | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setD(await api<Dash>('/dashboard'));
      setUpdatedAt(Date.now());
      setError('');
    } catch (e) { setError((e as Error).message); }
  }, []);

  useEffect(() => {
    load();
    const poll = setInterval(load, 30000);       // dados ao vivo
    const clock = setInterval(() => setNow(Date.now()), 15000);
    return () => { clearInterval(poll); clearInterval(clock); };
  }, [load]);

  async function seed() {
    setBusy(true);
    try { await api('/demo/seed', { method: 'POST' }); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const maxDiv = useMemo(() => Math.max(1, ...(d?.top_divergences.map((x) => Math.abs(x.diff)) ?? [1])), [d]);
  const maxCat = useMemo(() => Math.max(1, ...(d?.categories.map((c) => c.units) ?? [1])), [d]);
  const dateLabel = new Date(now).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const timeLabel = new Date(now).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  if (!d) return <div className="loading">{error || 'Carregando operação…'}</div>;

  const empty = d.counts.warehouses === 0 && d.counts.trucks === 0;
  const openOrders = d.orders.filter((o) => o.status === 'open');
  const queueTotal = d.counts.open_orders + d.counts.picked_orders;

  return (
    <div className="dash">
      <header className="dash-head">
        <div>
          <span className="overline"><span className="live" /> Ao vivo · {company?.name}</span>
          <h1>{dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1)}</h1>
          <p className="dash-meta">
            <Svg size={13}>{Icon.clock}</Svg> {timeLabel}
            {updatedAt && <> · atualizado {ago(new Date(updatedAt).toISOString().replace('T', ' ').slice(0, 19), now)}</>}
          </p>
        </div>
        <div className="dash-actions">
          <button className="icon-btn" onClick={load} title="Atualizar agora" aria-label="Atualizar agora"><Svg>{Icon.refresh}</Svg></button>
          {d.warehouses_map[0] && <Link className="btn ghost-btn" to={`/cd/${d.warehouses_map[0].id}`}><Svg size={16}>{Icon.warehouse}</Svg> Abrir CD</Link>}
          <Link className="btn" to="/cargo"><Svg size={16}>{Icon.plus}</Svg> Novo plano de carga</Link>
        </div>
      </header>
      {error && <div className="error">{error}</div>}

      {empty ? (
        <section className="onboard">
          <div>
            <h2>Seu espaço está pronto.</h2>
            <p>Cadastre um armazém e um veículo, ou carregue uma operação de exemplo completa para explorar tudo em 3D.</p>
            <div className="row">
              {canManage(user) && <button onClick={seed} disabled={busy}>{busy ? 'Gerando…' : 'Carregar operação de exemplo'}</button>}
              <Link className="btn ghost-btn" to="/cd">Cadastrar armazém</Link>
              <Link className="btn ghost-btn" to="/cargo">Cadastrar veículo</Link>
            </div>
          </div>
          <ol className="onboard-steps">
            <li><Svg>{Icon.warehouse}</Svg><span><b>Armazém</b>ruas, posições e níveis</span></li>
            <li><Svg>{Icon.box}</Svg><span><b>Produtos</b>endereçados no 3D</span></li>
            <li><Svg>{Icon.route}</Svg><span><b>Pedidos</b>rota de picking</span></li>
            <li><Svg>{Icon.truck}</Svg><span><b>Carga</b>plano no caminhão</span></li>
          </ol>
        </section>
      ) : (
        <>
          <div className="kpis-row">
            <Kpi i={0} label="Unidades em estoque" value={d.stock_units} format={(v) => nf.format(Math.round(v))}
              sub={<>{nf.format(d.counts.products)} SKUs em {d.counts.warehouses} CD{d.counts.warehouses > 1 ? 's' : ''}</>} />
            <Kpi i={1} label="Ocupação dos endereços" value={d.occupancy_pct} format={pf} pct={d.occupancy_pct} />
            <Kpi i={2} label="Acuracidade do inventário" value={d.inventory_accuracy_pct} format={pf} pct={d.inventory_accuracy_pct}
              sub={d.counted_products ? <>{nf.format(d.counted_products)} itens contados · <span className={d.counts.divergences ? 'neg' : ''}>{d.counts.divergences} divergentes</span></> : 'nenhuma contagem ainda'} />
            <Kpi i={3} label="Pedidos na fila" value={d.counts.open_orders} format={(v) => nf.format(Math.round(v))}
              pct={queueTotal ? (d.counts.picked_orders / queueTotal) * 100 : null}
              sub={<>{d.counts.picked_orders} de {queueTotal} já separados</>} />
            <Kpi i={4} label="Ocupação média da frota" value={d.fleet_util_pct} format={pf} pct={d.fleet_util_pct}
              sub={<>{d.counts.load_plans} planos · {d.counts.trucks} veículos</>} />
          </div>

          <div className="dgrid">
            {d.warehouses_map.length > 0 && <Heatmap maps={d.warehouses_map} />}

            <Card title="Atividade" sub="Últimos eventos da operação" className="span-4 activity-card">
              <ol className="feed">
                {d.activity.map((a, i) => (
                  <li key={i} style={{ '--i': i } as CSSProperties} onClick={() => nav(ACT[a.type].to(a))}>
                    <span className={`feed-icon t-${a.type}`}><Svg size={15}>{ACT[a.type].icon}</Svg></span>
                    <span className="feed-text">{ACT[a.type].text(a)}</span>
                    <time>{ago(a.at, now)}</time>
                  </li>
                ))}
                {!d.activity.length && <li className="muted">Sem eventos ainda.</li>}
              </ol>
            </Card>

            <Card title="Fila de separação" sub={`${openOrders.length} aguardando`} className="span-4"
              action={d.warehouses_map[0] && <Link to={`/cd/${d.warehouses_map[0].id}`} className="dlink">Picking <Svg size={14}>{Icon.arrowRight}</Svg></Link>}>
              <ul className="queue">
                {d.orders.map((o) => (
                  <li key={o.id} className={o.status} onClick={() => nav(`/cd/${o.warehouse_id}`)}>
                    <div>
                      <b>{o.code}</b>
                      <small>{o.warehouse} · {o.lines} linhas · {nf.format(o.units)} un</small>
                    </div>
                    {o.status === 'open'
                      ? <span className="pill wait"><Svg size={12}>{Icon.clock}</Svg>{ago(o.created_at, now)}</span>
                      : <span className="pill done"><Svg size={12}>{Icon.check}</Svg>separado</span>}
                  </li>
                ))}
                {!d.orders.length && <li className="muted">Nenhum pedido.</li>}
              </ul>
            </Card>

            <Card title="Frota · planos de carga" sub="Ocupação do baú e da capacidade de peso" className="span-4"
              action={<Link to="/cargo" className="dlink">CargoFit <Svg size={14}>{Icon.arrowRight}</Svg></Link>}>
              <ul className="fleet">
                {d.plans.map((p) => (
                  <li key={p.id} onClick={() => nav(`/cargo/plano/${p.id}`)}>
                    <div className="fleet-top">
                      <div><b>{p.name}</b><small>{p.truck} · {p.placed}/{p.total} volumes</small></div>
                      {p.warnings > 0 && <span className="pill alert"><Svg size={12}>{Icon.alert}</Svg>{p.warnings} alerta{p.warnings > 1 ? 's' : ''}</span>}
                    </div>
                    <div className="fleet-bars">
                      <span>Volume</span><Bar pct={p.volumePct} label={`Volume ${pf(p.volumePct)}`} /><em>{pf(p.volumePct)}</em>
                      <span>Peso</span><Bar pct={p.weightPct} tone={p.weightPct >= 99.9 ? 'alert' : 'brand'} label={`Peso ${pf(p.weightPct)}`} /><em>{pf(p.weightPct)}</em>
                    </div>
                  </li>
                ))}
                {!d.plans.length && <li className="muted">Nenhum plano de carga.</li>}
              </ul>
            </Card>

            <Card title="Maiores divergências" sub="Contagem física × sistema" className="span-4">
              <ul className="divs">
                {d.top_divergences.map((x) => (
                  <li key={x.id} onClick={() => nav(`/cd/${x.warehouse_id}`)}>
                    <div className="divs-top">
                      <div><b>{x.name}</b><small>{x.sku} · R{x.aisle}/P{x.rack}/N{x.level}</small></div>
                      <strong className={x.diff < 0 ? 'neg' : 'pos'}>{x.diff > 0 ? '+' : '−'}{Math.abs(x.diff)}</strong>
                    </div>
                    <Bar pct={(Math.abs(x.diff) / maxDiv) * 100} tone="alert" label={`${x.diff < 0 ? 'Falta' : 'Sobra'} de ${Math.abs(x.diff)} un`} />
                    <small>{x.diff < 0 ? 'falta' : 'sobra'} · sistema {x.qty_system} · contado {x.qty_counted}</small>
                  </li>
                ))}
                {!d.top_divergences.length && <li className="muted">Inventário sem divergências.</li>}
              </ul>
            </Card>

            <Card title="Estoque por categoria" sub="Unidades no sistema" className="span-12">
              <ul className="cats">
                {d.categories.map((c) => (
                  <li key={c.category}>
                    <span className="cats-name">{c.category}<small>{c.products} SKUs</small></span>
                    <Bar pct={(c.units / maxCat) * 100} label={`${c.category}: ${nf.format(c.units)} un`} />
                    <em>{nf.format(c.units)}</em>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
