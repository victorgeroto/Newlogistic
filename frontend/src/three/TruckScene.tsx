import { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Edges, Html } from '@react-three/drei';
import type { LoadPlan, Truck } from '../api';

export const S = 0.01; // cm → m

export const PALETTE = ['#c69c72', '#5c3d2e', '#eadbc8', '#a0522d', '#6f4e37', '#3a3a3a', '#8c7b6b', '#d9c6ae', '#7a5230', '#b08968'];
export const CHASSIS_Y = 0.9;

/** Cabine, chassi, rodas, assoalho e baú transparente. Origem = parede da cabine, no chão. */
export function TruckBody({ truck: t, accent }: { truck: Truck; accent: string }) {
  const L = t.length * S, W = t.width * S, H = t.height * S;
  return (
    <group>
        {/* cabine */}
        <group position={[-1.1, 0, W / 2]}>
          <mesh position={[0, CHASSIS_Y + 0.9, 0]} castShadow>
            <boxGeometry args={[2, 1.9, W * 0.98]} />
            <meshStandardMaterial color={accent} metalness={0.3} roughness={0.4} />
          </mesh>
          <mesh position={[-1.01, CHASSIS_Y + 1.3, 0]}>
            <boxGeometry args={[0.02, 0.8, W * 0.85]} />
            <meshStandardMaterial color="#141110" metalness={0.8} roughness={0.1} />
          </mesh>
        </group>
  
        {/* chassi e rodas */}
        <mesh position={[L / 2 - 1, CHASSIS_Y - 0.15, W / 2]}>
          <boxGeometry args={[L + 2.2, 0.3, W * 0.6]} />
          <meshStandardMaterial color="#2a2420" />
        </mesh>
        {[t.front_axle_x != null ? t.front_axle_x * S : -1.2, t.rear_axle_x != null ? t.rear_axle_x * S : L * 0.75].map((ax, i) =>
          [0, W].map((z) => (
            <mesh key={`${i}-${z}`} position={[ax, 0.5, z]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.5, 0.5, 0.35, 24]} />
              <meshStandardMaterial color="#141110" />
            </mesh>
          ))
        )}
  
        <group position={[0, CHASSIS_Y, 0]}>
          {/* assoalho e baú transparente */}
          <mesh position={[L / 2, -0.02, W / 2]} receiveShadow>
            <boxGeometry args={[L, 0.04, W]} />
            <meshStandardMaterial color="#8b6f55" />
          </mesh>
          <mesh position={[L / 2, H / 2, W / 2]}>
            <boxGeometry args={[L, H, W]} />
            <meshStandardMaterial color={t.color} transparent opacity={0.08} depthWrite={false} />
            <Edges color="#e8d9c5" />
          </mesh>
      </group>
    </group>
  );
}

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
  const chassisY = CHASSIS_Y;

  return (
    <Canvas shadows camera={{ position: [L * 1.1, span * 0.9, W + span * 0.9], fov: 45 }}>
      <color attach="background" args={[background]} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[L, span * 2, W * 3]} intensity={1.2} castShadow />
      <hemisphereLight args={['#fff4e6', '#2b1d14', 0.4]} />
      <OrbitControls target={[L / 2, chassisY + H / 2, W / 2]} makeDefault />

      {/* chão */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[L / 2, 0, W / 2]} receiveShadow>
        <planeGeometry args={[L * 3 + 10, W * 8 + 10]} />
        <meshStandardMaterial color="#3a2c22" />
      </mesh>

      <TruckBody truck={t} accent={accent} />
      <group position={[0, chassisY, 0]}>
        {boxes.slice(0, visible).map((b) => (
          <mesh key={b.seq} position={[(b.x + b.l / 2) * S, (b.y + b.h / 2) * S, (b.z + b.w / 2) * S]} castShadow receiveShadow>
            <boxGeometry args={[b.l * S - 0.004, b.h * S - 0.004, b.w * S - 0.004]} />
            <meshStandardMaterial color={itemColor(plan, b.item)} roughness={0.75} />
            <Edges color="#141110" />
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
