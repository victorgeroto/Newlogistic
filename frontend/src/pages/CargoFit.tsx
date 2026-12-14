import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, canManage, useSession, type CargoItem, type LoadPlan, type PlanStats, type Truck } from '../api';

type PlanRow = { id: number; name: string; created_at: string; truck_name: string; stats: PlanStats };

const newItem = (): CargoItem => ({ name: '', length: 60, width: 40, height: 40, weight: 15, qty: 10, stop: 1, rotate: true, upright: true, stackable: true, color: null });
const emptyTruck = { name: '', length: 850, width: 248, height: 260, max_weight: 14000, front_axle_x: -120, rear_axle_x: 620, front_axle_max: 6000, rear_axle_max: 10000, color: '#e5e7eb' };

export default function CargoFit() {
  const user = useSession((s) => s.user);
  const nav = useNavigate();
  const [trucks, setTrucks] = useState<Truck[]>([]);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [truckForm, setTruckForm] = useState(false);
  const [truckId, setTruckId] = useState<number>(0);
  const [name, setName] = useState('');
  const [items, setItems] = useState<CargoItem[]>([newItem()]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const t = await api<Truck[]>('/trucks');
    setTrucks(t);
    setTruckId((cur) => cur || t[0]?.id || 0);
    setPlans(await api<PlanRow[]>('/load-plans'));
  };
  useEffect(() => { load().catch((e) => setError(e.message)); }, []);

  const setItem = (i: number, patch: Partial<CargoItem>) => setItems(items.map((it, k) => (k === i ? { ...it, ...patch } : it)));

  async function optimize(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const plan = await api<LoadPlan>('/load-plans', { body: { truck_id: truckId, name, items } });
      nav(`/cargo/plano/${plan.id}`);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>CargoFit</h1><p className="muted">Otimização 3D de carga: dimensões, peso, empilhamento, rotação, ordem de entrega e eixos.</p></div>
      </header>
      {error && <div className="error">{error}</div>}

      <div className="cards2">
        <section className="card">
          <div className="row between">
            <h3>Frota</h3>
            {canManage(user) && <button className="small" onClick={() => setTruckForm(!truckForm)}>{truckForm ? 'Cancelar' : '+ Veículo'}</button>}
          </div>
          {truckForm && <TruckForm onSaved={async () => { setTruckForm(false); await load(); }} />}
          <ul className="items">
            {trucks.map((t) => (
              <li key={t.id}>
                <div className="row between">
                  <b>{t.name}</b>
                  {canManage(user) && <button className="link" onClick={async () => {
                    if (!confirm(`Excluir ${t.name} e seus planos?`)) return;
                    await api(`/trucks/${t.id}`, { method: 'DELETE' });
                    setTruckId(0);
                    await load();
                  }}>excluir</button>}
                </div>
                <small>Baú {t.length}×{t.width}×{t.height} cm · {t.max_weight.toLocaleString('pt-BR')} kg
                  {t.front_axle_x != null && t.rear_axle_x != null && <> · eixos em {t.front_axle_x} / {t.rear_axle_x} cm</>}</small>
              </li>
            ))}
            {!trucks.length && <li className="muted">Cadastre um veículo para planejar cargas.</li>}
          </ul>
        </section>

        <section className="card">
          <h3>Planos salvos</h3>
          <ul className="items">
            {plans.map((p) => (
              <li key={p.id}>
                <Link to={`/cargo/plano/${p.id}`}><b>{p.name}</b></Link>
                <small>{p.truck_name} · {p.stats.placedUnits}/{p.stats.totalUnits} volumes · {p.stats.volumePct.toFixed(0)}% volume · {p.stats.weightPct.toFixed(0)}% peso</small>
              </li>
            ))}
            {!plans.length && <li className="muted">Nenhum plano ainda.</li>}
          </ul>
        </section>
      </div>

      <section className="card">
        <h3>Novo plano de carga</h3>
        <form onSubmit={optimize} className="form">
          <div className="row">
            <label style={{ flex: 2 }}>Nome do plano<input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Ex.: Rota Zona Sul 14/12" /></label>
            <label style={{ flex: 1 }}>Veículo
              <select value={truckId} onChange={(e) => setTruckId(Number(e.target.value))} required>
                {trucks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          </div>
          <div className="table-wrap">
            <table className="items-table">
              <thead>
                <tr>
                  <th>Volume</th><th>C (cm)</th><th>L (cm)</th><th>A (cm)</th><th>Peso (kg)</th><th>Qtd</th>
                  <th title="1 = primeira entrega (fica perto da porta)">Parada</th>
                  <th title="Pode girar">Girar</th><th title="Este lado para cima">↑</th><th title="Aceita caixas por cima">Empilha</th><th>Cor</th><th />
                </tr>
              </thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={i}>
                    <td><input value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} required placeholder="Caixa M" /></td>
                    {(['length', 'width', 'height', 'weight', 'qty', 'stop'] as const).map((k) => (
                      <td key={k}><input type="number" min={k === 'weight' ? 0 : 1} step={k === 'weight' ? '0.1' : '1'} value={it[k]} onChange={(e) => setItem(i, { [k]: Number(e.target.value) })} /></td>
                    ))}
                    <td><input type="checkbox" checked={it.rotate} onChange={(e) => setItem(i, { rotate: e.target.checked })} /></td>
                    <td><input type="checkbox" checked={it.upright} onChange={(e) => setItem(i, { upright: e.target.checked })} /></td>
                    <td><input type="checkbox" checked={it.stackable} onChange={(e) => setItem(i, { stackable: e.target.checked })} /></td>
                    <td><input type="color" value={it.color || '#3b82f6'} onChange={(e) => setItem(i, { color: e.target.value })} /></td>
                    <td><button type="button" className="link" onClick={() => setItems(items.filter((_, k) => k !== i))} disabled={items.length === 1}>×</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            <button type="button" className="ghost" onClick={() => setItems([...items, newItem()])}>+ Tipo de volume</button>
            <button disabled={busy || !truckId}>{busy ? 'Otimizando…' : 'Otimizar carga em 3D'}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function TruckForm({ onSaved }: { onSaved: () => Promise<void> }) {
  const [f, setF] = useState(emptyTruck);
  const [error, setError] = useState('');
  const u = (k: keyof typeof emptyTruck) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value });
  return (
    <form className="form grid2" onSubmit={async (e) => {
      e.preventDefault();
      setError('');
      try { await api('/trucks', { body: f }); await onSaved(); } catch (err) { setError((err as Error).message); }
    }}>
      <label className="span2">Nome<input value={f.name} onChange={u('name')} required placeholder="Truck baú 8,5 m" /></label>
      <label>Comprimento baú (cm)<input type="number" value={f.length} onChange={u('length')} /></label>
      <label>Largura (cm)<input type="number" value={f.width} onChange={u('width')} /></label>
      <label>Altura (cm)<input type="number" value={f.height} onChange={u('height')} /></label>
      <label>Capacidade (kg)<input type="number" value={f.max_weight} onChange={u('max_weight')} /></label>
      <label title="Distância a partir da parede da cabine; negativo = sob a cabine">Eixo dianteiro x (cm)<input type="number" value={f.front_axle_x} onChange={u('front_axle_x')} /></label>
      <label>Eixo traseiro x (cm)<input type="number" value={f.rear_axle_x} onChange={u('rear_axle_x')} /></label>
      <label>Limite carga diant. (kg)<input type="number" value={f.front_axle_max} onChange={u('front_axle_max')} /></label>
      <label>Limite carga tras. (kg)<input type="number" value={f.rear_axle_max} onChange={u('rear_axle_max')} /></label>
      <label>Cor do baú<input type="color" value={f.color} onChange={u('color')} /></label>
      {error && <div className="error span2">{error}</div>}
      <button className="span2">Salvar veículo</button>
    </form>
  );
}
