import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, canManage, useSession } from '../api';

type Stats = Record<'warehouses' | 'products' | 'divergences' | 'open_orders' | 'trucks' | 'load_plans' | 'users', number>;

export default function Dashboard() {
  const user = useSession((s) => s.user);
  const [stats, setStats] = useState<Stats | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = () => api<Stats>('/dashboard').then(setStats).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function seed() {
    setBusy(true);
    setError('');
    try {
      await api('/demo/seed', { method: 'POST' });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const tiles: [keyof Stats, string, string][] = [
    ['warehouses', 'Armazéns', '/cd'],
    ['products', 'Produtos endereçados', '/cd'],
    ['divergences', 'Divergências de estoque', '/cd'],
    ['open_orders', 'Pedidos a separar', '/cd'],
    ['trucks', 'Veículos', '/cargo'],
    ['load_plans', 'Planos de carga', '/cargo'],
  ];

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Olá, {user?.name.split(' ')[0]}</h1>
          <p className="muted">Visão geral da operação da sua empresa.</p>
        </div>
        {canManage(user) && (
          <button onClick={seed} disabled={busy}>{busy ? 'Gerando…' : 'Gerar dados de demonstração'}</button>
        )}
      </header>
      {error && <div className="error">{error}</div>}
      <div className="tiles">
        {tiles.map(([k, label, to]) => (
          <Link key={k} to={to} className={`tile ${k === 'divergences' && stats?.divergences ? 'warn' : ''}`}>
            <span>{label}</span>
            <b>{stats ? stats[k] : '–'}</b>
          </Link>
        ))}
      </div>
      <div className="cards2">
        <section className="card">
          <h3>CD 3D</h3>
          <p className="muted">Gêmeo digital do armazém: localize produtos, veja a rota de separação otimizada e as divergências entre sistema e contagem física.</p>
          <Link to="/cd" className="btn">Abrir armazéns</Link>
        </section>
        <section className="card">
          <h3>CargoFit</h3>
          <p className="muted">Monte a carga do caminhão em 3D considerando dimensões, peso, empilhamento, ordem de entrega e carga por eixo.</p>
          <Link to="/cargo" className="btn">Planejar carga</Link>
        </section>
      </div>
    </div>
  );
}
