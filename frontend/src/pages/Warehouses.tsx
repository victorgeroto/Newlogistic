import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, canManage, useSession, type Warehouse } from '../api';

const empty = { name: '', aisles: 4, racks_per_aisle: 10, levels: 4, bay_width: 2.7, bay_depth: 1.1, level_height: 1.5, aisle_width: 3, floor_color: '#1f2937', rack_color: '#f97316' };

export function WarehouseForm({ initial, onSubmit, submitLabel }: {
  initial: typeof empty; onSubmit: (v: typeof empty) => Promise<void>; submitLabel: string;
}) {
  const [f, setF] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const n = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { await onSubmit(f); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return (
    <form className="form grid2" onSubmit={submit}>
      <label className="span2">Nome<input value={f.name} onChange={n('name')} required /></label>
      <label>Ruas<input type="number" min={1} max={60} value={f.aisles} onChange={n('aisles')} /></label>
      <label>Posições por rua<input type="number" min={1} max={100} value={f.racks_per_aisle} onChange={n('racks_per_aisle')} /></label>
      <label>Níveis<input type="number" min={1} max={12} value={f.levels} onChange={n('levels')} /></label>
      <label>Largura do vão (m)<input type="number" step="0.1" value={f.bay_width} onChange={n('bay_width')} /></label>
      <label>Profundidade (m)<input type="number" step="0.1" value={f.bay_depth} onChange={n('bay_depth')} /></label>
      <label>Altura do nível (m)<input type="number" step="0.1" value={f.level_height} onChange={n('level_height')} /></label>
      <label>Largura do corredor (m)<input type="number" step="0.1" value={f.aisle_width} onChange={n('aisle_width')} /></label>
      <label>Cor do piso<input type="color" value={f.floor_color} onChange={n('floor_color')} /></label>
      <label>Cor das estruturas<input type="color" value={f.rack_color} onChange={n('rack_color')} /></label>
      {error && <div className="error span2">{error}</div>}
      <button className="span2" disabled={busy}>{submitLabel}</button>
    </form>
  );
}

export default function Warehouses() {
  const user = useSession((s) => s.user);
  const [list, setList] = useState<Warehouse[]>([]);
  const [creating, setCreating] = useState(false);
  const load = () => api<Warehouse[]>('/warehouses').then(setList);
  useEffect(() => { load(); }, []);

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>CD 3D</h1><p className="muted">Armazéns da empresa. Cada layout é personalizado em dimensões e cores.</p></div>
        {canManage(user) && <button onClick={() => setCreating(!creating)}>{creating ? 'Cancelar' : 'Novo armazém'}</button>}
      </header>
      {creating && (
        <section className="card">
          <WarehouseForm initial={empty} submitLabel="Criar armazém" onSubmit={async (v) => {
            await api('/warehouses', { body: v });
            setCreating(false);
            await load();
          }} />
        </section>
      )}
      <div className="list">
        {list.map((w) => (
          <Link key={w.id} to={`/cd/${w.id}`} className="row-card">
            <div>
              <b>{w.name}</b>
              <small className="muted">{w.aisles} ruas × {w.racks_per_aisle} posições × {w.levels} níveis</small>
            </div>
            <div className="chips">
              <span className="chip">{w.product_count} produtos</span>
              <span className="chip">{w.open_orders} pedidos abertos</span>
              <span className={`chip ${w.divergences ? 'chip-warn' : ''}`}>{w.divergences} divergências</span>
            </div>
          </Link>
        ))}
        {!list.length && <p className="muted">Nenhum armazém ainda. Crie um ou gere dados de demonstração no Painel.</p>}
      </div>
    </div>
  );
}
