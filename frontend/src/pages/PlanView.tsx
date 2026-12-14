import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, useSession, type LoadPlan } from '../api';
import TruckScene, { itemColor } from '../three/TruckScene';

const fmt = (n: number, d = 0) => n.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: d });

export default function PlanView() {
  const { id } = useParams();
  const nav = useNavigate();
  const company = useSession((s) => s.company);
  const [plan, setPlan] = useState<LoadPlan | null>(null);
  const [visible, setVisible] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showCog, setShowCog] = useState(true);
  const [error, setError] = useState('');
  const timer = useRef<number | null>(null);

  useEffect(() => {
    api<LoadPlan>(`/load-plans/${id}`).then((p) => { setPlan(p); setVisible(p.placements.length); }).catch((e) => setError(e.message));
  }, [id]);

  useEffect(() => {
    if (!playing || !plan) return;
    timer.current = window.setInterval(() => {
      setVisible((v) => {
        if (v >= plan.placements.length) { setPlaying(false); return v; }
        return v + 1;
      });
    }, Math.max(15, 2500 / plan.placements.length));
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [playing, plan]);

  if (!plan) return <div className="loading">{error || 'Carregando plano…'}</div>;
  const s = plan.stats;
  const t = plan.truck;
  const current = [...plan.placements].sort((a, b) => a.seq - b.seq)[visible - 1];

  return (
    <div className="split">
      <aside className="panel">
        <div className="panel-head">
          <button className="ghost" onClick={() => nav('/cargo')}>←</button>
          <div><b>{plan.name}</b><small className="muted">{t.name} · {t.length}×{t.width}×{t.height} cm</small></div>
        </div>
        <div className="panel-body">
          <div className="kpis">
            <div><span>Volumes</span><b>{s.placedUnits}/{s.totalUnits}</b></div>
            <div><span>Ocupação</span><b>{fmt(s.volumePct, 1)}%</b><Meter pct={s.volumePct} /></div>
            <div><span>Peso</span><b>{fmt(s.weight)} kg</b><Meter pct={s.weightPct} /></div>
            <div><span>Comprimento usado</span><b>{fmt(s.loadLength)} cm</b></div>
            {s.axles && <>
              <div><span>Eixo dianteiro</span><b>{fmt(s.axles.front)} kg</b>{t.front_axle_max ? <Meter pct={(s.axles.front / t.front_axle_max) * 100} /> : null}</div>
              <div><span>Eixo traseiro</span><b>{fmt(s.axles.rear)} kg</b>{t.rear_axle_max ? <Meter pct={(s.axles.rear / t.rear_axle_max) * 100} /> : null}</div>
            </>}
          </div>

          {s.warnings.length > 0
            ? <ul className="warnings">{s.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            : <div className="ok">Carga dentro dos limites. ✔</div>}

          {plan.unplaced.length > 0 && (
            <div className="card mini">
              <b>Não carregados</b>
              <ul className="route-list">{plan.unplaced.map((u) => <li key={`${u.item}-${u.reason}`}>{u.count}× {u.name} — falta de {u.reason}</li>)}</ul>
            </div>
          )}

          <h4>Sequência de carregamento</h4>
          <div className="row">
            <button className="small" onClick={() => { if (visible >= plan.placements.length) setVisible(0); setPlaying(!playing); }}>
              {playing ? 'Pausar' : '▶ Animar'}
            </button>
            <label className="row"><input type="checkbox" checked={showCog} onChange={(e) => setShowCog(e.target.checked)} /> Centro de gravidade</label>
          </div>
          <input type="range" min={0} max={plan.placements.length} value={visible} onChange={(e) => { setPlaying(false); setVisible(Number(e.target.value)); }} />
          <small className="muted">
            Passo {visible}/{plan.placements.length}
            {current && <> — {current.name} (parada {current.stop}) em x={fmt(current.x)} y={fmt(current.y)} z={fmt(current.z)} cm</>}
          </small>

          <h4>Itens</h4>
          <ul className="items">
            {plan.items.map((it, i) => (
              <li key={i}>
                <div className="row"><i className="swatch" style={{ background: itemColor(plan, i) }} /><b>{it.name}</b></div>
                <small>{it.qty}× {it.length}×{it.width}×{it.height} cm · {it.weight} kg · parada {it.stop}
                  {!it.stackable && ' · não empilha'}{it.upright && ' · este lado p/ cima'}</small>
              </li>
            ))}
          </ul>
          <button className="danger small" onClick={async () => {
            if (!confirm('Excluir este plano?')) return;
            await api(`/load-plans/${plan.id}`, { method: 'DELETE' });
            nav('/cargo');
          }}>Excluir plano</button>
        </div>
      </aside>
      <section className="stage">
        <TruckScene plan={plan} visible={visible} background={company?.scene_background || '#141110'} accent={company?.primary_color || '#3b2418'} showCog={showCog} />
        <div className="legend"><span>Cabine à esquerda · última entrega carregada primeiro, junto à cabine</span></div>
      </section>
    </div>
  );
}

function Meter({ pct }: { pct: number }) {
  const v = Math.max(0, Math.min(100, pct));
  return <div className="meter"><div style={{ width: `${v}%`, background: pct > 100 ? '#b3261e' : pct > 90 ? '#a0522d' : 'var(--primary)' }} /></div>;
}
