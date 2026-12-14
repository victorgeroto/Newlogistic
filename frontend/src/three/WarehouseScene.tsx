import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Instances, Instance, Line, Html, Grid } from '@react-three/drei';
import * as THREE from 'three';
import type { Product, Warehouse } from '../api';

export const CROSS = 1.5;

export function rowZ(wh: Warehouse, aisle: number) {
  return (aisle - 1) * (wh.bay_depth + wh.aisle_width);
}

export function slotCenter(wh: Warehouse, p: Pick<Product, 'aisle' | 'rack' | 'level'>): [number, number, number] {
  return [
    (p.rack - 1) * wh.bay_width + wh.bay_width / 2,
    (p.level - 1) * wh.level_height + wh.level_height * 0.4 + 0.08,
    rowZ(wh, p.aisle) + wh.bay_depth / 2,
  ];
}

export const isDivergent = (p: Product) => p.qty_counted != null && p.qty_counted !== p.qty_system;

export function Racks({ wh }: { wh: Warehouse }) {
  const H = wh.levels * wh.level_height;
  const uprights: [number, number, number][] = [];
  const beams: [number, number, number][] = [];
  for (let a = 1; a <= wh.aisles; a++) {
    const z0 = rowZ(wh, a);
    for (let k = 0; k <= wh.racks_per_aisle; k++) {
      const x = k * wh.bay_width;
      uprights.push([x, H / 2, z0 + 0.04], [x, H / 2, z0 + wh.bay_depth - 0.04]);
    }
    for (let k = 0; k < wh.racks_per_aisle; k++)
      for (let l = 0; l < wh.levels; l++)
        beams.push([k * wh.bay_width + wh.bay_width / 2, l * wh.level_height + 0.04, z0 + wh.bay_depth / 2]);
  }
  return (
    <group>
      <Instances limit={uprights.length} castShadow>
        <boxGeometry args={[0.08, H, 0.08]} />
        <meshStandardMaterial color={wh.rack_color} metalness={0.4} roughness={0.5} />
        {uprights.map((p, i) => <Instance key={i} position={p} />)}
      </Instances>
      <Instances limit={beams.length} receiveShadow>
        <boxGeometry args={[wh.bay_width - 0.08, 0.06, wh.bay_depth]} />
        <meshStandardMaterial color="#b9a58e" metalness={0.3} roughness={0.6} />
        {beams.map((p, i) => <Instance key={i} position={p} />)}
      </Instances>
    </group>
  );
}

export function ProductBox({ wh, p, state, accent, onClick }: {
  wh: Warehouse; p: Product; state: 'normal' | 'dim' | 'highlight' | 'divergent'; accent: string; onClick: () => void;
}) {
  const ref = useRef<THREE.Mesh>(null);
  const [x, y, z] = slotCenter(wh, p);
  const size: [number, number, number] = [wh.bay_width * 0.8, wh.level_height * 0.7, wh.bay_depth * 0.85];
  const base = state === 'divergent' ? '#ef4444' : state === 'highlight' ? accent : p.color || '#8c7b6b';
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const m = ref.current.material as THREE.MeshStandardMaterial;
    if (state === 'highlight' || state === 'divergent') m.emissiveIntensity = 0.5 + Math.sin(clock.elapsedTime * 4) * 0.4;
  });
  return (
    <mesh
      ref={ref}
      position={[x, y, z]}
      castShadow
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      onPointerOver={() => (document.body.style.cursor = 'pointer')}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={base}
        emissive={state === 'highlight' || state === 'divergent' ? base : '#000000'}
        emissiveIntensity={0}
        transparent
        opacity={state === 'dim' ? 0.18 : 1}
        roughness={0.7}
      />
    </mesh>
  );
}

function Picker({ path, color }: { path: THREE.Vector3[]; color: string }) {
  const ref = useRef<THREE.Group>(null);
  const curve = useMemo(() => {
    const lengths = [0];
    for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1] + path[i].distanceTo(path[i - 1]));
    return { lengths, total: lengths.at(-1) || 1 };
  }, [path]);
  useFrame(({ clock }) => {
    if (!ref.current || path.length < 2) return;
    const speed = 4; // m/s
    const d = (clock.elapsedTime * speed) % curve.total;
    let i = 1;
    while (i < curve.lengths.length - 1 && curve.lengths[i] < d) i++;
    const a = path[i - 1], b = path[i];
    const seg = curve.lengths[i] - curve.lengths[i - 1] || 1;
    ref.current.position.lerpVectors(a, b, (d - curve.lengths[i - 1]) / seg);
    ref.current.lookAt(b.x, ref.current.position.y, b.z);
  });
  return (
    <group ref={ref}>
      <mesh position={[0, 0.5, 0]} castShadow>
        <capsuleGeometry args={[0.25, 0.6, 4, 12]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.4} />
      </mesh>
      <mesh position={[0, 1.05, 0.15]}>
        <sphereGeometry args={[0.08]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>
    </group>
  );
}

export interface WarehouseSceneProps {
  wh: Warehouse;
  products: Product[];
  highlight: Set<number>;
  showDivergences: boolean;
  route: { x: number; z: number }[] | null;
  routeStops?: Product[];
  accent: string;
  background: string;
  onSelect: (p: Product | null) => void;
  selected: Product | null;
}

export default function WarehouseScene(props: WarehouseSceneProps) {
  const { wh, products, highlight, showDivergences, route, accent, background, onSelect, selected } = props;
  const X = wh.racks_per_aisle * wh.bay_width;
  const Z = wh.aisles * (wh.bay_depth + wh.aisle_width);
  const center: [number, number, number] = [X / 2, 0, Z / 2];
  const span = Math.max(X, Z);
  const hasFocus = highlight.size > 0;
  const routePts = useMemo(() => (route ? route.map((p) => new THREE.Vector3(p.x, 0.12, p.z)) : null), [route]);

  return (
    <Canvas shadows camera={{ position: [X / 2 - span * 0.55, span * 0.6, Z + span * 0.45], fov: 45 }} onPointerMissed={() => onSelect(null)}>
      <color attach="background" args={[background]} />
      <fog attach="fog" args={[background, span * 1.2, span * 3.5]} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[X, span, Z * 1.5]} intensity={1.2} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-span} shadow-camera-right={span} shadow-camera-top={span} shadow-camera-bottom={-span} />
      <hemisphereLight args={['#fff4e6', '#2b1d14', 0.4]} />
      <OrbitControls target={center} maxPolarAngle={Math.PI / 2.05} makeDefault />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[X / 2, 0, Z / 2]} receiveShadow onClick={() => onSelect(null)}>
        <planeGeometry args={[X + CROSS * 2 + 8, Z + CROSS * 2 + 8]} />
        <meshStandardMaterial color={wh.floor_color} roughness={0.95} />
      </mesh>
      <Grid position={[X / 2, 0.005, Z / 2]} args={[X + 10, Z + 10]} cellSize={1} sectionSize={5}
        cellColor="#ffffff" sectionColor={accent} cellThickness={0.3} sectionThickness={0.8} fadeDistance={span * 2} infiniteGrid={false} />

      {/* Doca / expedição */}
      <mesh position={[-CROSS, 0.02, -CROSS]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.9, 32]} />
        <meshStandardMaterial color={accent} />
      </mesh>
      <Html position={[-CROSS, 0.4, -CROSS - 1]} center className="scene-label">Doca</Html>

      <Racks wh={wh} />
      {Array.from({ length: wh.aisles }, (_, i) => (
        <Html key={i} position={[-0.9, wh.levels * wh.level_height + 0.4, rowZ(wh, i + 1) + wh.bay_depth / 2]} center className="scene-label">
          Rua {i + 1}
        </Html>
      ))}

      {products.map((p) => {
        let state: 'normal' | 'dim' | 'highlight' | 'divergent' = 'normal';
        if (highlight.has(p.id) || selected?.id === p.id) state = 'highlight';
        else if (showDivergences && isDivergent(p)) state = 'divergent';
        else if (hasFocus || showDivergences) state = 'dim';
        return <ProductBox key={p.id} wh={wh} p={p} state={state} accent={accent} onClick={() => onSelect(p)} />;
      })}

      {selected && (
        <Html position={slotCenter(wh, selected).map((v, i) => (i === 1 ? v + wh.level_height * 0.6 : v)) as [number, number, number]} center>
          <div className="scene-tip">
            <b>{selected.name}</b>
            <div>{selected.sku} · Rua {selected.aisle} · Pos {selected.rack} · Nív {selected.level}</div>
            <div>Sistema: {selected.qty_system}{selected.qty_counted != null && <> · Contado: {selected.qty_counted}</>}</div>
          </div>
        </Html>
      )}

      {routePts && routePts.length > 1 && (
        <>
          <Line points={routePts} color={accent} lineWidth={4} dashed dashSize={0.6} gapSize={0.3} />
          <Picker path={routePts} color={accent} />
          {props.routeStops?.map((p, i) => {
            const [x, , z] = slotCenter(wh, p);
            return (
              <Html key={p.id} position={[x, wh.levels * wh.level_height + 0.6, z]} center>
                <div className="route-badge" style={{ background: accent }}>{i + 1}</div>
              </Html>
            );
          })}
        </>
      )}
    </Canvas>
  );
}
