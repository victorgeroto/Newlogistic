import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, useSession, type Company, type User } from '../api';

type AuthResp = { user: User; company: Company };

function AuthCard({ title, children, footer }: { title: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-card">
        <h1>NewLogistic</h1>
        <p className="muted">CD em 3D + otimização de carga para a sua empresa</p>
        <h2>{title}</h2>
        {children}
        <div className="auth-footer">{footer}</div>
      </div>
    </div>
  );
}

export function Login() {
  const set = useSession((s) => s.set);
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api<AuthResp>('/auth/login', { body: { email, password } });
      set(r);
      nav('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Entrar" footer={<>Sua empresa ainda não tem espaço? <Link to="/cadastro">Criar espaço</Link></>}>
      <form onSubmit={submit} className="form">
        <label>E-mail<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
        <label>Senha<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <div className="error">{error}</div>}
        <button disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </AuthCard>
  );
}

export function Register() {
  const set = useSession((s) => s.set);
  const nav = useNavigate();
  const [f, setF] = useState({ companyName: '', name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const upd = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api<AuthResp>('/auth/register', { body: f });
      set(r);
      nav('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Criar espaço da empresa" footer={<>Já tem conta? <Link to="/">Entrar</Link></>}>
      <form onSubmit={submit} className="form">
        <label>Nome da empresa<input value={f.companyName} onChange={upd('companyName')} required minLength={2} /></label>
        <label>Seu nome<input value={f.name} onChange={upd('name')} required minLength={2} /></label>
        <label>E-mail<input type="email" value={f.email} onChange={upd('email')} required /></label>
        <label>Senha (mín. 8, com letras e números)<input type="password" value={f.password} onChange={upd('password')} required minLength={8} /></label>
        {error && <div className="error">{error}</div>}
        <button disabled={busy}>{busy ? 'Criando…' : 'Criar espaço'}</button>
      </form>
    </AuthCard>
  );
}
