import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, canManage, useSession, type Order, type Product, type RouteResult, type Warehouse } from '../api';
import WarehouseScene, { isDivergent } from '../three/WarehouseScene';
import { WarehouseForm } from './Warehouses';

type Tab = 'buscar' | 'pedidos' | 'divergencias' | 'produto' | 'layout';
type WhFull = Warehouse & { products: Product[] };

export default function WarehouseView() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user, company } = useSession();
  const [wh, setWh] = useState<WhFull | null>(null);
  const [tab, setTab] = useState<Tab>('buscar');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Product | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const w = await api<WhFull>(`/warehouses/${id}`);
    setWh(w);
    setSelected((s) => (s ? w.products.find((p) => p.id === s.id) || null : null));
    setOrders(await api<Order[]>(`/warehouses/${id}/orders`));
  }, [id]);
  useEffect(() => { load().catch((e) => setError(e.message)); }, [load]);

  const results = useMemo(() => {
    const t = query.trim().toLowerCase();
    if (!wh || !t) return [];
    return wh.products.filter((p) => p.sku.toLowerCase().includes(t) || p.name.toLowerCase().includes(t)).slice(0, 30);
  }, [wh, query]);

  const divergent = useMemo(() => (wh ? wh.products.filter(isDivergent) : []), [wh]);

  const highlight = useMemo(() => {
    if (tab === 'pedidos' && route) return new Set(route.order.items.map((i) => i.product_id));
    if (tab === 'buscar') return new Set(results.map((p) => p.id));
    return new Set<number>();
  }, [tab, route, results]);

  const stopsInOrder = useMemo(() => {
    if (!route || !wh) return [];
    const byId = new Map(wh.products.map((p) => [p.id, p]));
    return route.stops.map((s) => byId.get(s.product_id)).filter((p): p is Product => !!p);
  }, [route, wh]);

  async function showRoute(o: Order) {
    setError('');
    try {
      const r = await api<RouteResult>(`/orders/${o.id}/route`);
      setRoute(r);
    } catch (e) { setError((e as Error).message); }
  }

  async function pick(o: Order) {
    setError('');
    try {
      await api(`/orders/${o.id}/pick`, { method: 'POST' });
      setRoute(null);
      await load();
    } catch (e) { setError((e as Error).message); }
  }

  if (!wh) return <div className="loading">{error || 'Carregando armazém…'}</div>;

  return (
    <div className="split">
      <aside className="panel">
        <div className="panel-head">
          <button className="ghost" onClick={() => nav('/cd')}>←</button>
          <div><b>{wh.name}</b><small className="muted">{wh.product_count} produtos · {wh.aisles} ruas</small></div>
        </div>
        <div className="tabs">
          <button className={tab === 'buscar' ? 'on' : ''} onClick={() => setTab('buscar')}>Localizar</button>
          <button className={tab === 'pedidos' ? 'on' : ''} onClick={() => setTab('pedidos')}>Picking</button>
          <button className={tab === 'divergencias' ? 'on' : ''} onClick={() => setTab('divergencias')}>
            Divergências{divergent.length > 0 && <span className="badge">{divergent.length}</span>}
          </button>
          <button className={tab === 'produto' ? 'on' : ''} onClick={() => setTab('produto')}>+ Produto</button>
          {canManage(user) && <button className={tab === 'layout' ? 'on' : ''} onClick={() => setTab('layout')}>Layout</button>}
        </div>
        {error && <div className="error">{error}</div>}

        {tab === 'buscar' && (
          <div className="panel-body">
            <input placeholder="Buscar por SKU ou nome…" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
            <ul className="items">
              {results.map((p) => (
                <li key={p.id} className={selected?.id === p.id ? 'on' : ''} onClick={() => setSelected(p)}>
                  <b>{p.name}</b>
                  <small>{p.sku} · Rua {p.aisle} · Pos {p.rack} · Nív {p.level} · {p.qty_system} un</small>
                </li>
              ))}
              {query && !results.length && <li className="muted">Nada encontrado.</li>}
            </ul>
          </div>
        )}

        {tab === 'pedidos' && (
          <div className="panel-body">
            <NewOrder wh={wh} onCreated={load} />
            <ul className="items">
              {orders.map((o) => (
                <li key={o.id} className={route?.order.id === o.id ? 'on' : ''}>
                  <div className="row">
                    <b>{o.code}</b>
                    <span className={`chip ${o.status === 'picked' ? 'chip-ok' : ''}`}>{o.status === 'picked' ? 'separado' : 'aberto'}</span>
                  </div>
                  <small>{o.items.length} itens · {o.items.reduce((s, i) => s + i.qty, 0)} un</small>
                  {o.status === 'open' && (
                    <div className="row">
                      <button className="small" onClick={() => showRoute(o)}>Ver rota</button>
                      <button className="small ghost" onClick={() => pick(o)}>Confirmar separação</button>
                    </div>
                  )}
                  {route?.order.id === o.id && (
                    <ol className="route-list">
                      <li className="muted">Distância total: <b>{route.distance.toFixed(1)} m</b> (doca → doca)</li>
                      {stopsInOrder.map((p) => {
                        const it = o.items.find((i) => i.product_id === p.id);
                        return <li key={p.id}>{p.name} — R{p.aisle}/P{p.rack}/N{p.level} · <b>{it?.qty} un</b></li>;
                      })}
                    </ol>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {tab === 'divergencias' && (
          <div className="panel-body">
            <p className="muted">Produtos em que a contagem física difere do sistema. Em vermelho no 3D.</p>
            <ul className="items">
              {divergent.map((p) => (
                <li key={p.id} className={selected?.id === p.id ? 'on' : ''} onClick={() => setSelected(p)}>
                  <b>{p.name}</b>
                  <small>{p.sku} · R{p.aisle}/P{p.rack}/N{p.level}</small>
                  <small>Sistema {p.qty_system} · Contado {p.qty_counted} · <b className={p.qty_counted! < p.qty_system ? 'neg' : 'pos'}>
                    {p.qty_counted! - p.qty_system > 0 ? '+' : ''}{p.qty_counted! - p.qty_system}</b></small>
                </li>
              ))}
              {!divergent.length && <li className="muted">Nenhuma divergência. 🎉</li>}
            </ul>
          </div>
        )}

        {tab === 'produto' && <ProductForm wh={wh} onSaved={load} />}

        {tab === 'layout' && (
          <div className="panel-body">
            <WarehouseForm initial={wh} submitLabel="Salvar layout" onSubmit={async (v) => {
              await api(`/warehouses/${wh.id}`, { method: 'PUT', body: v });
              await load();
            }} />
            <button className="danger" onClick={async () => {
              if (!confirm(`Excluir o armazém "${wh.name}" e todos os seus produtos e pedidos?`)) return;
              await api(`/warehouses/${wh.id}`, { method: 'DELETE' });
              nav('/cd');
            }}>Excluir armazém</button>
          </div>
        )}

        {selected && <SelectedProduct p={selected} onChange={load} manage={canManage(user)} />}
      </aside>

      <section className="stage">
        <WarehouseScene
          wh={wh}
          products={wh.products}
          highlight={highlight}
          showDivergences={tab === 'divergencias'}
          route={tab === 'pedidos' && route ? route.path : null}
          routeStops={stopsInOrder}
          accent={company?.accent_color || '#c69c72'}
          background={company?.scene_background || '#141110'}
          selected={selected}
          onSelect={setSelected}
        />
        <div className="legend">
          <span><i style={{ background: company?.accent_color }} /> destaque / rota</span>
          <span><i style={{ background: '#ef4444' }} /> divergência</span>
          <span>Arraste para girar · roda do mouse para zoom · clique numa caixa</span>
        </div>
      </section>
    </div>
  );
}

function SelectedProduct({ p, onChange, manage }: { p: Product; onChange: () => Promise<void>; manage: boolean }) {
  const [count, setCount] = useState<string>(String(p.qty_counted ?? p.qty_system));
  const [error, setError] = useState('');
  useEffect(() => setCount(String(p.qty_counted ?? p.qty_system)), [p]);
  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try { await fn(); await onChange(); } catch (e) { setError((e as Error).message); }
  };
  return (
    <div className="selected">
      <b>{p.name}</b>
      <small>{p.sku} · {p.category || 'sem categoria'} · Rua {p.aisle} · Pos {p.rack} · Nível {p.level}</small>
      <div className="row">
        <span>Sistema: <b>{p.qty_system}</b></span>
        {p.qty_counted != null && <span>Contado: <b className={isDivergent(p) ? 'neg' : ''}>{p.qty_counted}</b></span>}
      </div>
      <div className="row">
        <input type="number" min={0} value={count} onChange={(e) => setCount(e.target.value)} style={{ width: 90 }} />
        <button className="small" onClick={() => run(() => api(`/products/${p.id}/count`, { body: { qty_counted: Number(count) } }))}>Registrar contagem</button>
      </div>
      {manage && isDivergent(p) && (
        <button className="small ghost" onClick={() => run(() => api(`/products/${p.id}/reconcile`, { method: 'POST' }))}>
          Ajustar sistema para {p.qty_counted}
        </button>
      )}
      {error && <div className="error">{error}</div>}
    </div>
  );
}

function ProductForm({ wh, onSaved }: { wh: Warehouse; onSaved: () => Promise<void> }) {
  const [f, setF] = useState({ sku: '', name: '', category: '', aisle: 1, rack: 1, level: 1, qty_system: 0, color: '#c69c72' });
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const u = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      await api(`/warehouses/${wh.id}/products`, { body: f });
      setMsg(`${f.sku} cadastrado.`);
      setF({ ...f, sku: '', name: '' });
      await onSaved();
    } catch (err) { setError((err as Error).message); }
  }
  return (
    <form className="form grid2 panel-body" onSubmit={submit}>
      <label>SKU<input value={f.sku} onChange={u('sku')} required /></label>
      <label>Categoria<input value={f.category} onChange={u('category')} /></label>
      <label className="span2">Nome<input value={f.name} onChange={u('name')} required /></label>
      <label>Rua (1–{wh.aisles})<input type="number" min={1} max={wh.aisles} value={f.aisle} onChange={u('aisle')} /></label>
      <label>Posição (1–{wh.racks_per_aisle})<input type="number" min={1} max={wh.racks_per_aisle} value={f.rack} onChange={u('rack')} /></label>
      <label>Nível (1–{wh.levels})<input type="number" min={1} max={wh.levels} value={f.level} onChange={u('level')} /></label>
      <label>Quantidade<input type="number" min={0} value={f.qty_system} onChange={u('qty_system')} /></label>
      <label>Cor no 3D<input type="color" value={f.color} onChange={u('color')} /></label>
      {error && <div className="error span2">{error}</div>}
      {msg && <div className="ok span2">{msg}</div>}
      <button className="span2">Cadastrar produto</button>
    </form>
  );
}

function NewOrder({ wh, onCreated }: { wh: WhFull; onCreated: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [lines, setLines] = useState<{ product_id: number; qty: number }[]>([]);
  const [pid, setPid] = useState<number>(wh.products[0]?.id || 0);
  const [qty, setQty] = useState(1);
  const [error, setError] = useState('');
  if (!open) return <button className="small" onClick={() => setOpen(true)}>+ Novo pedido</button>;
  return (
    <div className="card mini">
      <input placeholder="Código do pedido" value={code} onChange={(e) => setCode(e.target.value)} />
      <div className="row">
        <select value={pid} onChange={(e) => setPid(Number(e.target.value))}>
          {wh.products.map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
        </select>
        <input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} style={{ width: 70 }} />
        <button className="small" onClick={() => pid && setLines([...lines.filter((l) => l.product_id !== pid), { product_id: pid, qty }])}>+</button>
      </div>
      <ul className="route-list">
        {lines.map((l) => {
          const p = wh.products.find((x) => x.id === l.product_id);
          return <li key={l.product_id}>{p?.sku} × {l.qty} <button className="link" onClick={() => setLines(lines.filter((x) => x !== l))}>remover</button></li>;
        })}
      </ul>
      {error && <div className="error">{error}</div>}
      <div className="row">
        <button className="small" disabled={!code || !lines.length} onClick={async () => {
          setError('');
          try {
            await api(`/warehouses/${wh.id}/orders`, { body: { code, items: lines } });
            setOpen(false); setCode(''); setLines([]);
            await onCreated();
          } catch (e) { setError((e as Error).message); }
        }}>Criar pedido</button>
        <button className="small ghost" onClick={() => setOpen(false)}>Cancelar</button>
      </div>
    </div>
  );
}
