import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { api, canManage, useSession, type Company, type User } from './api';
import { Login, Register } from './pages/Auth';
import { Icon, Svg } from './components/icons';
import Dashboard from './pages/Dashboard';
import Warehouses from './pages/Warehouses';
import CargoFit from './pages/CargoFit';
import Settings from './pages/Settings';

// As telas 3D carregam sob demanda (three.js é pesado)
const WarehouseView = lazy(() => import('./pages/WarehouseView'));
const PlanView = lazy(() => import('./pages/PlanView'));
const Simulation = lazy(() => import('./pages/Simulation'));

function useBrandTheme(company: Company | null) {
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--primary', company?.primary_color || '#3b2418');
    root.setProperty('--accent', company?.accent_color || '#c69c72');
    document.title = company ? `${company.name} · NewLogistic` : 'NewLogistic';
  }, [company]);
}

function Shell() {
  const { user, company, logout } = useSession();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          {company?.logo_url ? <img src={company.logo_url} alt="" /> : <div className="brand-mark">{company?.name.slice(0, 1)}</div>}
          <div>
            <b>{company?.name}</b>
            <small className="powered"><img src="/logo-mark-dark.svg" alt="" width={13} height={13} />NewLogistic</small>
          </div>
        </div>
        <nav>
          <span className="nav-section">Operação</span>
          <NavLink to="/" end><Svg>{Icon.grid}</Svg>Painel</NavLink>
          <NavLink to="/cd"><Svg>{Icon.warehouse}</Svg>CD 3D</NavLink>
          <NavLink to="/cargo"><Svg>{Icon.truck}</Svg>CargoFit</NavLink>
          <NavLink to="/simulacao"><Svg>{Icon.sim}</Svg>Simulação</NavLink>
          <span className="nav-section">Conta</span>
          <NavLink to="/config"><Svg>{canManage(user) ? Icon.settings : Icon.users}</Svg>{canManage(user) ? 'Empresa & equipe' : 'Equipe'}</NavLink>
        </nav>
        <div className="me">
          <span className="avatar">{user?.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}</span>
          <div className="me-name">{user?.name}<small>{user?.role === 'owner' ? 'Proprietário' : user?.role === 'admin' ? 'Administrador' : 'Operador'}</small></div>
          <button className="icon-btn dark" onClick={logout} title="Sair" aria-label="Sair"><Svg>{Icon.logout}</Svg></button>
        </div>
      </aside>
      <main className="content">
        <Suspense fallback={<div className="loading">Carregando cena 3D…</div>}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/cd" element={<Warehouses />} />
            <Route path="/cd/:id" element={<WarehouseView />} />
            <Route path="/cargo" element={<CargoFit />} />
            <Route path="/cargo/plano/:id" element={<PlanView />} />
            <Route path="/simulacao" element={<Simulation />} />
            <Route path="/config" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}

export default function App() {
  const { user, company, set } = useSession();
  const [checking, setChecking] = useState(true);
  useBrandTheme(company);

  // Restaura a sessão a partir do cookie httpOnly (se existir)
  useEffect(() => {
    api<{ user: User; company: Company }>('/auth/me')
      .then((r) => set({ user: r.user, company: r.company }))
      .catch(() => undefined)
      .finally(() => setChecking(false));
  }, [set]);

  if (checking) return <div className="loading">Carregando…</div>;
  if (!user)
    return (
      <Routes>
        <Route path="/cadastro" element={<Register />} />
        <Route path="*" element={<Login />} />
      </Routes>
    );
  return <Shell />;
}
