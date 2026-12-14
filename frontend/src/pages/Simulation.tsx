import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useSession, type LoadPlan, type Order, type PlanStats, type Product, type RouteResult, type Warehouse } from '../api';
import { boxesLoaded, buildTimeline, fmtClock, phaseAt, pickerAt, type Phase } from '../three/simTimeline';
import type { CamMode } from '../three/SimScene';
import { Icon, Svg } from '../components/icons';

const SimScene = lazy(() => import('../three/SimScene'));

type WhFull = Warehouse & { products: Product[] };
type PlanRow = { id: number; name: string; truck_name: string; stats: PlanStats };

const SPEEDS = [1, 2, 5, 10, 20];
const nf = new Intl.NumberFormat('pt-BR');

export default function Simulation() {
  const company = useSession((s) => s.company);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [whId, setWhId] = useState<number | null>(null);
  const [wh, setWh] = useState<WhFull | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderId, setOrderId] = useState<number | null>(null);
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [planId, setPlanId] = useState<number | null>(null);
  const [plan, setPlan] = useState<LoadPlan | null>(null);
  const [error, setError] = useState('');

  const tRef = useRef(0);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(5);
  const [cam, setCam] = useState<CamMode>('overview');

  // Catálogo: armazéns e planos salvos da empresa
  useEffect(() => {
    Promise.all([api<Warehouse[]>('/warehouses'), api<PlanRow[]>('/load-plans')])
      .then(([w, p]) => {
        setWarehouses(w);
        setPlans(p);
        const first = w.find((x) => x.open_orders > 0) || w[0];
        if (first) setWhId(first.id);
        if (p[0]) setPlanId(p[0].id);
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!whId) return;
    setWh(null); setRoute(null); setOrderId(null);
    Promise.all([api<WhFull>(`/warehouses/${whId}`), api<Order[]>(`/warehouses/${whId}/orders`)])
      .then(([w, o]) => {
        setWh(w);
        setOrders(o);
        const first = o.find((x) => x.status === 'open') || o[0];
        setOrderId(first ? first.id : null);
      })
      .catch((e) => setError(e.message));
  }, [whId]);

  useEffect(() => {
    if (!orderId) { setRoute(null); return; }
    api<RouteResult>(`/orders/${orderId}/route`).then(setRoute).catch((e) => setError(e.message));
  }, [orderId]);

  useEffect(() => {
    if (!planId) { setPlan(null); return; }
    api<LoadPlan>(`/load-plans/${planId}`).then(setPlan).catch((e) => setError(e.message));
  }, [planId]);

  const productsById = useMemo(() => new Map((wh?.products || []).map((p) => [p.id, p])), [wh]);

  const tl = useMemo(() => {
    if (!wh) return null;
    const stops = (route?.stops || [])
      .map((s) => ({ product: productsById.get(s.product_id), qty: s.qty }))
      .filter((s): s is { product: Product; qty: number } => !!s.product);
    const path = route?.path?.length ? route.path : [{ x: -1.5, z: -1.5 }];
    return buildTimeline(wh, path, stops, plan);
  }, [wh, route, plan, productsById]);

  // Nova combinação → volta ao início
  const restart = useCallback(() => { tRef.current = 0; setT(0); }, []);
  useEffect(() => { restart(); setPlaying(false); }, [tl, restart]);
  useEffect(() => { if (tl && t >= tl.total) setPlaying(false); }, [t, tl]);

  const onTick = useCallback((v: number) => setT(v), []);
  const seek = (v: number) => { tRef.current = v; setT(v); };

  const orderIds = useMemo(() => new Set((route?.stops || []).map((s) => s.product_id)), [route]);
  const pickedIds = useMemo(() => new Set((tl?.stops || []).filter((s) => t >= s.t1).map((s) => s.product.id)), [tl, t]);

  const events = useMemo(() => {
    if (!tl) return [];
    const ev: { t: number; text: string; kind: 'pick' | 'dock' | 'load' | 'done' }[] = [];
    tl.stops.forEach((s, i) => ev.push({
      t: s.t1, kind: 'pick',
      text: `Coletou ${s.qty}× ${s.product.name} · Rua ${s.product.aisle} · Pos ${s.product.rack} · Nív ${s.product.level} (${i + 1}/${tl.stops.length})`,
    }));
    ev.push({ t: tl.walkEnd, kind: 'dock', text: `Pedido na doca · ${nf.format(Math.round(tl.distance))} m percorridos` });
    if (tl.boxes.length) {
      ev.push({ t: tl.loadStart, kind: 'dock', text: 'Conferência concluída · início do carregamento' });
      const stopsSeen = new Set<number>();
      tl.boxes.forEach((b, i) => {
        // primeiro volume de cada entrega: as últimas entregas entram primeiro, junto à cabine
        if (!stopsSeen.has(b.stop)) {
          stopsSeen.add(b.stop);
          ev.push({ t: tl.boxStart[i] + tl.flight, kind: 'load', text: `Carregando entrega ${b.stop}` });
        }
      });
      ev.push({ t: tl.total - 2, kind: 'done', text: `Caminhão carregado · ${tl.boxes.length} volumes · ${nf.format(Math.round(tl.cumWeight[tl.cumWeight.length - 1] || 0))} kg` });
    }
    return ev.sort((a, b) => a.t - b.t);
  }, [tl]);

  if (error) return <div className="page"><div className="error">{error}</div></div>;
  if (!warehouses.length && !error) {
    return (
      <div className="page">
        <h1>Simulação</h1>
        <p className="muted">Cadastre um armazém com pedidos e um plano de carga (ou gere os dados de demonstração no <Link to="/">Painel</Link>) para simular a operação.</p>
      </div>
    );
  }

  const phase: Phase = tl ? phaseAt(tl, t) : 'picking';
  const pk = tl ? pickerAt(tl, t) : { d: 0 };
  const loaded = tl ? boxesLoaded(tl, t) : 0;
  const weight = loaded ? tl!.cumWeight[loaded - 1] : 0;
  const picked = tl ? tl.stops.filter((s) => t >= s.t1).length : 0;
  const past = events.filter((e) => e.t <= t).slice(-7).reverse();
  const total = tl?.total || 1;
  const seg = (a: number, b: number) => ({ left: `${(a / total) * 100}%`, width: `${((b - a) / total) * 100}%` });
  const order = orders.find((o) => o.id === orderId);

  const steps: { key: Phase; label: string; detail: string }[] = [
    { key: 'picking', label: 'Separação', detail: `${picked}/${tl?.stops.length || 0} itens` },
    { key: 'dock', label: 'Expedição', detail: 'conferência na doca' },
    { key: 'loading', label: 'Carregamento', detail: plan ? `${loaded}/${tl?.boxes.length || 0} volumes` : 'sem plano' },
  ];
  const order3: Phase[] = ['picking', 'dock', 'loading', 'done'];
  const stepState = (k: Phase) => (order3.indexOf(phase) > order3.indexOf(k) ? 'done' : phase === k ? 'now' : '');

  return (
    <div className="split sim">
      <aside className="panel">
        <div className="panel-head">
          <div><b>Simulação da operação</b><small className="muted">Separação no CD → doca → caminhão, com dados salvos</small></div>
        </div>
        <div className="panel-body">
          <label className="field-label">Armazém
            <select value={whId ?? ''} onChange={(e) => setWhId(Number(e.target.value))}>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </label>
          <label className="field-label">Pedido
            <select value={orderId ?? ''} onChange={(e) => setOrderId(e.target.value ? Number(e.target.value) : null)} disabled={!orders.length}>
              {!orders.length && <option value="">Nenhum pedido neste armazém</option>}
              {orders.map((o) => <option key={o.id} value={o.id}>{o.code} · {o.items.length} itens{o.status === 'picked' ? ' · separado' : ''}</option>)}
            </select>
          </label>
          <label className="field-label">Plano de carga
            <select value={planId ?? ''} onChange={(e) => setPlanId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Sem carregamento</option>
              {plans.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.truck_name}</option>)}
            </select>
          </label>

          <div className="sim-transport">
            <button className="btn sim-play" onClick={() => { if (t >= total) restart(); setPlaying(!playing); }} disabled={!tl}>
              <Svg>{playing ? Icon.pause : Icon.play}</Svg>{playing ? 'Pausar' : t > 0 && t < total ? 'Continuar' : 'Simular'}
            </button>
            <button className="btn ghost-btn" onClick={() => { restart(); setPlaying(false); }} title="Reiniciar"><Svg>{Icon.refresh}</Svg></button>
            <div className="seg" role="group" aria-label="Velocidade">
              {SPEEDS.map((s) => <button key={s} className={speed === s ? 'on' : ''} onClick={() => setSpeed(s)}>{s}×</button>)}
            </div>
          </div>

          {tl && (
            <div className="sim-timeline">
              <div className="sim-track">
                <span className="ph ph-pick" style={seg(0, tl.walkEnd)} />
                <span className="ph ph-dock" style={seg(tl.walkEnd, tl.loadStart)} />
                {tl.boxes.length > 0 && <span className="ph ph-load" style={seg(tl.loadStart, tl.total)} />}
                <span className="sim-head" style={{ left: `${(t / total) * 100}%` }} />
              </div>
              <input type="range" min={0} max={total} step={0.1} value={t} aria-label="Linha do tempo"
                onChange={(e) => { setPlaying(false); seek(Number(e.target.value)); }} />
              <div className="sim-clock"><b>{fmtClock(t)}</b><span>de {fmtClock(total)} simulados</span></div>
            </div>
          )}

          <ol className="sim-steps">
            {steps.map((s) => (
              <li key={s.key} className={stepState(s.key)}>
                <i>{stepState(s.key) === 'done' ? <Svg size={12}>{Icon.check}</Svg> : null}</i>
                <div><b>{s.label}</b><small>{s.detail}</small></div>
              </li>
            ))}
          </ol>

          <div className="kpis">
            <div><span>Distância</span><b>{nf.format(Math.round(pk.d))} m</b><small className="muted">de {nf.format(Math.round(tl?.distance || 0))} m</small></div>
            <div><span>Itens separados</span><b>{picked}/{tl?.stops.length || 0}</b></div>
            <div><span>Volumes no caminhão</span><b>{loaded}/{tl?.boxes.length || 0}</b></div>
            <div><span>Peso carregado</span><b>{nf.format(Math.round(weight))} kg</b>{plan && <small className="muted">de {nf.format(plan.truck.max_weight)} kg</small>}</div>
          </div>

          <div className="sim-log">
            <b>Eventos</b>
            {past.length ? (
              <ul>
                {past.map((e) => (
                  <li key={`${e.t}-${e.text}`} className={`k-${e.kind}`}><time>{fmtClock(e.t)}</time><span>{e.text}</span></li>
                ))}
              </ul>
            ) : <p className="muted">Clique em <b>Simular</b> para o operador sair da doca e separar o pedido {order?.code}.</p>}
          </div>

          {plan && plan.stats.warnings.length > 0 && (
            <ul className="warnings">{plan.stats.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          )}
        </div>
      </aside>

      <section className="stage">
        {wh && tl ? (
          <Suspense fallback={<div className="stage-loading">Carregando cena 3D…</div>}>
            <SimScene
              wh={wh} products={wh.products} orderIds={orderIds} pickedIds={pickedIds}
              tl={tl} plan={plan} tRef={tRef} playing={playing} speed={speed} onTick={onTick}
              camMode={cam} accent={company?.accent_color || '#c69c72'} primary={company?.primary_color || '#3b2418'}
              background={company?.scene_background || '#141110'}
            />
          </Suspense>
        ) : <div className="stage-loading">Carregando dados…</div>}
        <div className="sim-cams seg" role="group" aria-label="Câmera">
          <button className={cam === 'overview' ? 'on' : ''} onClick={() => setCam('overview')}>Visão geral</button>
          <button className={cam === 'follow' ? 'on' : ''} onClick={() => setCam('follow')}>Seguir operador</button>
          <button className={cam === 'dock' ? 'on' : ''} onClick={() => setCam('dock')}>Doca</button>
        </div>
        <div className="sim-phase"><span className={`dot ph-${phase}`} />{
          { picking: 'Separando pedido', dock: 'Conferência na doca', loading: 'Carregando caminhão', done: plan ? 'Operação concluída' : 'Separação concluída' }[phase]
        }</div>
        <div className="legend">
          <span><i style={{ background: company?.accent_color || '#c69c72' }} />Item do pedido</span>
          <span><i style={{ background: 'rgba(140,123,107,.3)' }} />Item já coletado</span>
          <span>Linha tracejada: rota de separação · caminhão de ré na Doca 01</span>
        </div>
      </section>
    </div>
  );
}
