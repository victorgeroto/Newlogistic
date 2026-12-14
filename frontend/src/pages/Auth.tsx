import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, useSession, type Company, type User } from '../api';
import { Icon, Svg } from '../components/icons';

type AuthResp = { user: User; company: Company };

/* ---------- Ilustração isométrica (SVG puro, sem dependências) ---------- */
const ISO = { x: 26, y: 15, h: 30 };
function IsoBox({ gx, gy, gz, w = 1, d = 1, h = 1, top, left, right, delay = 0 }: {
  gx: number; gy: number; gz: number; w?: number; d?: number; h?: number; top: string; left: string; right: string; delay?: number;
}) {
  const px = (x: number, y: number, z: number) => [(x - y) * ISO.x, (x + y) * ISO.y - z * ISO.h] as const;
  const pts = (arr: (readonly [number, number])[]) => arr.map((p) => p.join(',')).join(' ');
  const z1 = gz + h;
  const T = pts([px(gx, gy, z1), px(gx + w, gy, z1), px(gx + w, gy + d, z1), px(gx, gy + d, z1)]);
  const L = pts([px(gx, gy + d, z1), px(gx + w, gy + d, z1), px(gx + w, gy + d, gz), px(gx, gy + d, gz)]);
  const R = pts([px(gx + w, gy, z1), px(gx + w, gy + d, z1), px(gx + w, gy + d, gz), px(gx + w, gy, gz)]);
  return (
    <g className="iso-box" style={{ animationDelay: `${delay}s` }}>
      <polygon points={L} fill={left} />
      <polygon points={R} fill={right} />
      <polygon points={T} fill={top} />
    </g>
  );
}

const CARAMEL = { top: '#e3c39d', left: '#b98c5f', right: '#9a7048' };
const SAND = { top: '#f6ecdf', left: '#dcc7ad', right: '#c4ab8c' };
const COCOA = { top: '#8a6448', left: '#5c3d2e', right: '#47301f' };

function Illustration() {
  const boxes = [
    { gx: 0, gy: 0, gz: 0, ...CARAMEL }, { gx: 1, gy: 0, gz: 0, ...SAND }, { gx: 2, gy: 0, gz: 0, ...CARAMEL },
    { gx: 0, gy: 1, gz: 0, ...COCOA }, { gx: 1, gy: 1, gz: 0, ...CARAMEL }, { gx: 2, gy: 1, gz: 0, ...SAND },
    { gx: 0, gy: 0, gz: 1, ...SAND }, { gx: 1, gy: 0, gz: 1, ...CARAMEL }, { gx: 0, gy: 1, gz: 1, ...CARAMEL },
    { gx: 0, gy: 0, gz: 2, ...COCOA },
  ];
  return (
    <svg viewBox="-110 -110 220 200" className="auth-illustration" aria-hidden="true">
      <ellipse cx="0" cy="62" rx="105" ry="30" fill="#000" opacity="0.25" />
      {/* palete */}
      <IsoBox gx={-0.15} gy={-0.15} gz={-0.25} w={3.3} d={2.3} h={0.25} top="#6b4a33" left="#3b2418" right="#2b1a10" />
      {boxes.map((b, i) => <IsoBox key={i} {...b} delay={i * 0.12} />)}
    </svg>
  );
}

function Field({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="field-control">
        <span className="field-icon"><Svg>{icon}</Svg></span>
        {children}
      </span>
    </label>
  );
}

function PasswordInput({ value, onChange, autoComplete, minLength }: {
  value: string; onChange: (v: string) => void; autoComplete: string; minLength?: number;
}) {
  const [show, setShow] = useState(false);
  return (
    <>
      <input type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} required minLength={minLength} autoComplete={autoComplete} placeholder="••••••••" />
      <button type="button" className="field-toggle" onClick={() => setShow(!show)} aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}>
        <Svg>{show ? Icon.eyeOff : Icon.eye}</Svg>
      </button>
    </>
  );
}

function AuthLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const isRegister = pathname === '/cadastro';
  return (
    <div className="auth">
      <section className="auth-hero">
        <div className="auth-brand">
          <span className="auth-logo"><Svg size={22}>{Icon.cube}</Svg></span>
          <span>NewLogistic</span>
        </div>
        <div className="auth-hero-body">
          <Illustration />
          <h1>Sua operação logística,<br /><em>em três dimensões.</em></h1>
          <p>Gêmeo digital do armazém e otimização de carga num só lugar, com um espaço exclusivo para a sua empresa.</p>
          <ul className="auth-features">
            <li><Svg>{Icon.cube}</Svg><div><b>CD em 3D</b><span>Localize produtos e veja divergências de inventário</span></div></li>
            <li><Svg>{Icon.route}</Svg><div><b>Picking otimizado</b><span>Rota mais curta entre corredores, animada</span></div></li>
            <li><Svg>{Icon.truck}</Svg><div><b>CargoFit</b><span>Carga do caminhão com peso, eixos e entregas</span></div></li>
          </ul>
        </div>
        <small className="auth-hero-foot">© {new Date().getFullYear()} NewLogistic</small>
      </section>

      <section className="auth-panel">
        <div className="auth-form-wrap">
          <div className="auth-tabs" role="tablist">
            <Link to="/" className={!isRegister ? 'on' : ''} role="tab" aria-selected={!isRegister}>Entrar</Link>
            <Link to="/cadastro" className={isRegister ? 'on' : ''} role="tab" aria-selected={isRegister}>Criar conta</Link>
          </div>
          {children}
          <p className="auth-secure"><Svg size={14}>{Icon.shield}</Svg> Sessão protegida com cookie seguro e criptografia de senha</p>
        </div>
      </section>
    </div>
  );
}

function useSubmit(path: string) {
  const set = useSession((s) => s.set);
  const nav = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(body: unknown) {
    setBusy(true);
    setError('');
    try {
      const r = await api<AuthResp>(path, { body });
      set(r);
      nav('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { run, error, busy };
}

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { run, error, busy } = useSubmit('/auth/login');
  const submit = (e: FormEvent) => { e.preventDefault(); run({ email, password }); };

  return (
    <AuthLayout>
      <header className="auth-head">
        <h2>Bem-vindo de volta</h2>
        <p>Entre com o e-mail cadastrado no espaço da sua empresa.</p>
      </header>
      <form onSubmit={submit} className="auth-form" noValidate={false}>
        <Field label="E-mail" icon={Icon.mail}>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus autoComplete="email" placeholder="voce@empresa.com" />
        </Field>
        <Field label="Senha" icon={Icon.lock}>
          <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
        </Field>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="auth-submit" disabled={busy}>{busy ? <span className="spinner" /> : 'Entrar'}</button>
      </form>
      <p className="auth-alt">Ainda não tem espaço? <Link to="/cadastro">Crie o da sua empresa</Link></p>
    </AuthLayout>
  );
}

export function Register() {
  const [f, setF] = useState({ companyName: '', name: '', email: '', password: '' });
  const { run, error, busy } = useSubmit('/auth/register');
  const upd = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const submit = (e: FormEvent) => { e.preventDefault(); run(f); };
  const strong = f.password.length >= 8 && /[A-Za-z]/.test(f.password) && /\d/.test(f.password);

  return (
    <AuthLayout>
      <header className="auth-head">
        <h2>Crie o espaço da sua empresa</h2>
        <p>Você será o proprietário e poderá convidar sua equipe depois.</p>
      </header>
      <form onSubmit={submit} className="auth-form">
        <Field label="Empresa" icon={Icon.building}>
          <input value={f.companyName} onChange={(e) => upd('companyName')(e.target.value)} required minLength={2} autoComplete="organization" placeholder="Transportes Exemplo Ltda." />
        </Field>
        <Field label="Seu nome" icon={Icon.user}>
          <input value={f.name} onChange={(e) => upd('name')(e.target.value)} required minLength={2} autoComplete="name" placeholder="Maria Silva" />
        </Field>
        <Field label="E-mail" icon={Icon.mail}>
          <input type="email" value={f.email} onChange={(e) => upd('email')(e.target.value)} required autoComplete="email" placeholder="voce@empresa.com" />
        </Field>
        <Field label="Senha" icon={Icon.lock}>
          <PasswordInput value={f.password} onChange={upd('password')} autoComplete="new-password" minLength={8} />
        </Field>
        <p className={`auth-hint ${f.password && (strong ? 'good' : 'bad')}`}>Mínimo de 8 caracteres, com letras e números.</p>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="auth-submit" disabled={busy}>{busy ? <span className="spinner" /> : 'Criar espaço'}</button>
      </form>
      <p className="auth-alt">Já tem conta? <Link to="/">Entrar</Link></p>
    </AuthLayout>
  );
}
