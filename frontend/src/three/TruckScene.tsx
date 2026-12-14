import { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Edges, Html } from '@react-three/drei';
import type { LoadPlan } from '../api';

const S = 0.01; // cm → m

const PALETTE = ['#3b82f6', '#f59e0b', '#22c55e', '#a855f7', '#ef4444', '#06b6d4', '#eab308', '#ec4899', '#14b8a6', '#f97316'];
export const itemColor = (plan: LoadPlan, idx: number) => plan.items[idx]?.color || PALETTE[idx % PALETTE.length];

/**
 * Coordenadas do packer: x = comprimento (0 = cabine), y = altura, z = largura.
 * Na cena: a cabine fica em x negativo.
 */
export default function TruckScene({ plan, visible, background, accent, showCog }: {
  plan: LoadPlan; visible: number; background: string; accent: string; showCog: boolean;
}) {
  const t = plan.truck;
  const L = t.length * S, W = t.width * S, H = t.height * S;
  const boxes = useMemo(() => [...plan.placements].sort((a, b) => a.seq - b.seq), [plan]);
  const span = Math.max(L, W, H);
  const chassisY = 0.9;

  return (
    <Canvas shadows camera={{ position: [L * 1.1, span * 0.9, W + span * 0.9], fov: 45 }}>
      <color attach="background" args={[background]} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[L, span * 2, W * 3]} intensity={1.2} castShadow />
      <hemisphereLight args={['#dbeafe', '#1e293b', 0.4]} />
      <OrbitControls target={[L / 2, chassisY + H / 2, W / 2]} makeDefault />

      {/* chão */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[L / 2, 0, W / 2]} receiveShadow>
        <planeGeometry args={[L * 3 + 10, W * 8 + 10]} />
        <meshStandardMaterial color="#334155" />
      </mesh>

      {/* cabine */}
      <group position={[-1.1, 0, W / 2]}>
        <mesh position={[0, chassisY + 0.9, 0]} castShadow>
          <boxGeometry args={[2, 1.9, W * 0.98]} />
          <meshStandardMaterial color={accent} metalness={0.3} roughness={0.4} />
        </mesh>
        <mesh position={[-1.01, chassisY + 1.3, 0]}>
          <boxGeometry args={[0.02, 0.8, W * 0.85]} />
          <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.1} />
        </mesh>
      </group>

      {/* chassi e rodas */}
      <mesh position={[L / 2 - 1, chassisY - 0.15, W / 2]}>
        <boxGeometry args={[L + 2.2, 0.3, W * 0.6]} />
        <meshStandardMaterial color="#1f2937" />
      </mesh>
      {[t.front_axle_x != null ? t.front_axle_x * S : -1.2, t.rear_axle_x != null ? t.rear_axle_x * S : L * 0.75].map((ax, i) =>
        [0, W].map((z) => (
          <mesh key={`${i}-${z}`} position={[ax, 0.5, z]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.5, 0.5, 0.35, 24]} />
            <meshStandardMaterial color="#111827" />
          </mesh>
        ))
      )}

      <group position={[0, chassisY, 0]}>
        {/* assoalho e baú transparente */}
        <mesh position={[L / 2, -0.02, W / 2]} receiveShadow>
          <boxGeometry args={[L, 0.04, W]} />
          <meshStandardMaterial color="#78716c" />
        </mesh>
        <mesh position={[L / 2, H / 2, W / 2]}>
          <boxGeometry args={[L, H, W]} />
          <meshStandardMaterial color={t.color} transparent opacity={0.08} depthWrite={false} />
          <Edges color="#e2e8f0" />
        </mesh>

        {boxes.slice(0, visible).map((b) => (
          <mesh key={b.seq} position={[(b.x + b.l / 2) * S, (b.y + b.h / 2) * S, (b.z + b.w / 2) * S]} castShadow receiveShadow>
            <boxGeometry args={[b.l * S - 0.004, b.h * S - 0.004, b.w * S - 0.004]} />
            <meshStandardMaterial color={itemColor(plan, b.item)} roughness={0.75} />
            <Edges color="#0f172a" />
          </mesh>
        ))}

        {showCog && plan.stats.cog && (
          <group position={[plan.stats.cog.x * S, plan.stats.cog.y * S, plan.stats.cog.z * S]}>
            <mesh>
              <sphereGeometry args={[0.12, 24, 24]} />
              <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.8} depthTest={false} />
            </mesh>
            <Html center position={[0, 0.35, 0]} className="scene-label">CG</Html>
          </group>
        )}
      </group>
      <Html position={[-1.1, chassisY + 2.3, W / 2]} center className="scene-label">Cabine</Html>
      <Html position={[L + 0.3, chassisY + H + 0.3, W / 2]} center className="scene-label">Porta</Html>
    </Canvas>
  );
}
