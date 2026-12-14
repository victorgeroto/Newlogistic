import { useEffect, useState, type FormEvent } from 'react';
import { api, canManage, useSession, type Company, type Role } from '../api';

type Member = { id: number; name: string; email: string; role: Role; created_at: string };
const roleLabel: Record<Role, string> = { owner: 'Proprietário', admin: 'Administrador', operator: 'Operador' };

export default function Settings() {
  const { user, company, set } = useSession();
  const manage = canManage(user);
  const [f, setF] = useState<Company | null>(company);
  const [members, setMembers] = useState<Member[]>([]);
  const [nu, setNu] = useState({ name: '', email: '', password: '', role: 'operator' as Role });
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const loadMembers = () => api<Member[]>('/users').then(setMembers);
  useEffect(() => { loadMembers(); }, []);
  useEffect(() => setF(company), [company]);

  async function saveCompany(e: FormEvent) {
    e.preventDefault();
    if (!f) return;
    setError(''); setMsg('');
    try {
      const c = await api<Company>('/company', { method: 'PUT', body: {
        name: f.name, primary_color: f.primary_color, accent_color: f.accent_color,
        scene_background: f.scene_background, logo_url: f.logo_url || null,
      } });
      set({ company: c });
      setMsg('Identidade visual salva.');
    } catch (err) { setError((err as Error).message); }
  }

  async function addMember(e: FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      await api('/users', { body: nu });
      setNu({ name: '', email: '', password: '', role: 'operator' });
      await loadMembers();
    } catch (err) { setError((err as Error).message); }
  }

  return (
    <div className="page">
      <header className="page-head"><div><h1>Empresa & equipe</h1><p className="muted">Personalize o espaço da sua empresa e gerencie quem tem acesso.</p></div></header>
      {error && <div className="error">{error}</div>}
      {msg && <div className="ok">{msg}</div>}
      <div className="cards2">
        {f && (
          <section className="card">
            <h3>Identidade visual</h3>
            <form className="form grid2" onSubmit={saveCompany}>
              <label className="span2">Nome da empresa<input value={f.name} disabled={!manage} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
              <label className="span2">URL do logo<input value={f.logo_url || ''} disabled={!manage} placeholder="https://…" onChange={(e) => setF({ ...f, logo_url: e.target.value })} /></label>
              <label>Cor primária<input type="color" value={f.primary_color} disabled={!manage} onChange={(e) => setF({ ...f, primary_color: e.target.value })} /></label>
              <label>Cor de destaque (3D)<input type="color" value={f.accent_color} disabled={!manage} onChange={(e) => setF({ ...f, accent_color: e.target.value })} /></label>
              <label>Fundo das cenas 3D<input type="color" value={f.scene_background} disabled={!manage} onChange={(e) => setF({ ...f, scene_background: e.target.value })} /></label>
              <div className="preview" style={{ background: f.scene_background }}>
                <span style={{ background: f.primary_color }} /><span style={{ background: f.accent_color }} />
              </div>
              {manage && <button className="span2">Salvar</button>}
            </form>
          </section>
        )}
        <section className="card">
          <h3>Equipe</h3>
          <ul className="items">
            {members.map((m) => (
              <li key={m.id}>
                <div className="row between">
                  <b>{m.name}</b>
                  <span className="chip">{roleLabel[m.role]}</span>
                </div>
                <div className="row between">
                  <small>{m.email}</small>
                  {manage && m.role !== 'owner' && m.id !== user?.id && (m.role === 'operator' || user?.role === 'owner') && (
                    <button className="link" onClick={async () => {
                      if (!confirm(`Remover ${m.name}?`)) return;
                      try { await api(`/users/${m.id}`, { method: 'DELETE' }); await loadMembers(); } catch (err) { setError((err as Error).message); }
                    }}>remover</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {manage && (
            <form className="form grid2" onSubmit={addMember}>
              <label>Nome<input value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} required /></label>
              <label>E-mail<input type="email" value={nu.email} onChange={(e) => setNu({ ...nu, email: e.target.value })} required /></label>
              <label>Senha inicial<input type="password" minLength={8} value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} required /></label>
              <label>Papel
                <select value={nu.role} onChange={(e) => setNu({ ...nu, role: e.target.value as Role })}>
                  <option value="operator">Operador</option>
                  {user?.role === 'owner' && <option value="admin">Administrador</option>}
                </select>
              </label>
              <button className="span2">Adicionar membro</button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
