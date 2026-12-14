import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Html, Line, Edges } from '@react-three/drei';
import * as THREE from 'three';
import type { LoadPlan, Product, Warehouse } from '../api';
import { CROSS, ProductBox, Racks } from './WarehouseScene';
import { CHASSIS_Y, S, TruckBody, itemColor } from './TruckScene';
import { boxesLoaded, pickerAt, type Timeline } from './simTimeline';

export type CamMode = 'overview' | 'follow' | 'dock';

/* ---------- Layout do barracão + pátio ---------- */
export function useSite(wh: Warehouse, plan: LoadPlan | null) {
  return useMemo(() => {
    const X = wh.racks_per_aisle * wh.bay_width;
    const Z = wh.aisles * (wh.bay_depth + wh.aisle_width);
    const dock = { x: -CROSS, z: -CROSS };
    const minX = -CROSS - 2.5, maxX = X + CROSS + 1.5;
    const wallZ = -CROSS - 1.2;            // parede da doca
    const maxZ = Z + 1.2;
    const height = Math.max(6, wh.levels * wh.level_height + 2);
    const L = plan ? plan.truck.length * S : 8, W = plan ? plan.truck.width * S : 2.5;
    // Caminhão de ré na doca: porta do baú encostada na parede, eixo x local → +z do mundo
    const truckPos = { x: dock.x + W / 2, z: wallZ - 0.35 - L };
    return { X, Z, dock, minX, maxX, wallZ, maxZ, height, L, W, truckPos };
  }, [wh, plan]);
}

/** mundo → local do caminhão (grupo rotacionado -90° em Y) */
const toTruckLocal = (site: ReturnType<typeof useSite>, wx: number, wy: number, wz: number) =>
  new THREE.Vector3(wz - site.truckPos.z, wy, site.truckPos.x - wx);

function Building({ site, wh }: { site: ReturnType<typeof useSite>; wh: Warehouse }) {
  const { minX, maxX, wallZ, maxZ, height, dock } = site;
  const w = maxX - minX, dpt = maxZ - wallZ;
  const doorW = Math.max(3.6, site.W + 1.2);
  const leftW = dock.x - doorW / 2 - minX;
  const rightW = maxX - (dock.x + doorW / 2);
  const wallMat = <meshStandardMaterial color="#e8d9c5" transparent opacity={0.14} depthWrite={false} side={THREE.DoubleSide} />;
  return (
    <group>
      {/* piso do galpão */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[minX + w / 2, 0.002, wallZ + dpt / 2]} receiveShadow>
        <planeGeometry args={[w, dpt]} />
        <meshStandardMaterial color={wh.floor_color} roughness={0.95} />
      </mesh>
      {/* faixas de corredor (piso pintado) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[dock.x, 0.004, (wallZ + site.Z) / 2]}>
        <planeGeometry args={[0.12, site.Z - wallZ]} />
        <meshStandardMaterial color="#c69c72" />
      </mesh>
      {/* paredes */}
      <mesh position={[minX + leftW / 2, height / 2, wallZ]}><boxGeometry args={[leftW, height, 0.12]} />{wallMat}<Edges color="#c69c72" /></mesh>
      <mesh position={[maxX - rightW / 2, height / 2, wallZ]}><boxGeometry args={[rightW, height, 0.12]} />{wallMat}<Edges color="#c69c72" /></mesh>
      <mesh position={[dock.x, height - 0.6, wallZ]}><boxGeometry args={[doorW, 1.2, 0.12]} />{wallMat}<Edges color="#c69c72" /></mesh>
      <mesh position={[minX + w / 2, height / 2, maxZ]}><boxGeometry args={[w, height, 0.12]} />{wallMat}<Edges color="#c69c72" /></mesh>
      <mesh position={[minX, height / 2, wallZ + dpt / 2]}><boxGeometry args={[0.12, height, dpt]} />{wallMat}<Edges color="#c69c72" /></mesh>
      <mesh position={[maxX, height / 2, wallZ + dpt / 2]}><boxGeometry args={[0.12, height, dpt]} />{wallMat}<Edges color="#c69c72" /></mesh>
      {/* pilares */}
      {[minX, maxX].flatMap((x) => [wallZ, maxZ].map((z) => (
        <mesh key={`${x}-${z}`} position={[x, height / 2, z]} castShadow><boxGeometry args={[0.35, height, 0.35]} /><meshStandardMaterial color="#5c3d2e" /></mesh>
      )))}
      {/* doca: nivelador + faixa de segurança */}
      <mesh position={[dock.x, 0.06, wallZ + 0.9]} receiveShadow><boxGeometry args={[doorW - 0.6, 0.12, 1.8]} /><meshStandardMaterial color="#8c7b6b" metalness={0.4} roughness={0.5} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[dock.x, 0.13, wallZ + 1.85]}><planeGeometry args={[doorW - 0.6, 0.18]} /><meshStandardMaterial color="#c69c72" /></mesh>
      <Html position={[dock.x, height + 0.4, wallZ]} center className="scene-label">Doca 01</Html>
    </group>
  );
}

function Yard({ site }: { site: ReturnType<typeof useSite> }) {
  const len = site.L + 8;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(site.minX + site.maxX) / 2, 0, site.wallZ - len / 2]} receiveShadow>
        <planeGeometry args={[site.maxX - site.minX + 12, len]} />
        <meshStandardMaterial color="#2a2420" roughness={1} />
      </mesh>
      {/* vaga demarcada */}
      {[-1, 1].map((s) => (
        <mesh key={s} rotation={[-Math.PI / 2, 0, 0]} position={[site.dock.x + s * (site.W / 2 + 0.45), 0.005, site.wallZ - len / 2 + 1]}>
          <planeGeometry args={[0.12, len - 3]} />
          <meshStandardMaterial color="#e8d9c5" />
        </mesh>
      ))}
    </group>
  );
}

function Picker({ tl, tRef, accent, carried }: { tl: Timeline; tRef: MutableRefObject<number>; accent: string; carried: number }) {
  const g = useRef<THREE.Group>(null);
  const heading = useRef(0);
  useFrame(() => {
    if (!g.current) return;
    const p = pickerAt(tl, tRef.current);
    g.current.position.set(p.x, 0, p.z);
    if (!Number.isNaN(p.heading)) heading.current = p.heading;
    g.current.rotation.y = heading.current;
  });
  const cartons = Math.min(carried, 8);
  return (
    <group ref={g}>
      <mesh position={[0, 0.85, 0]} castShadow>
        <capsuleGeometry args={[0.24, 0.9, 4, 12]} />
        <meshStandardMaterial color={accent} />
      </mesh>
      <mesh position={[0, 1.6, 0]} castShadow>
        <sphereGeometry args={[0.17, 16, 16]} />
        <meshStandardMaterial color="#e8d9c5" />
      </mesh>
      {/* carrinho de separação */}
      <group position={[0, 0, 0.75]}>
        <mesh position={[0, 0.45, 0]} castShadow><boxGeometry args={[0.7, 0.06, 0.95]} /><meshStandardMaterial color="#3a3a3a" metalness={0.6} roughness={0.4} /></mesh>
        {Array.from({ length: cartons }, (_, i) => (
          <mesh key={i} position={[((i % 2) - 0.5) * 0.3, 0.6 + Math.floor(i / 4) * 0.26, (Math.floor(i / 2) % 2 - 0.5) * 0.42]} castShadow>
            <boxGeometry args={[0.28, 0.24, 0.38]} />
            <meshStandardMaterial color="#c69c72" />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Volumes do plano voando da doca para a posição final no baú (instanciado: centenas de caixas). */
function LoadingBoxes({ tl, tRef, plan, site }: { tl: Timeline; tRef: MutableRefObject<number>; plan: LoadPlan; site: ReturnType<typeof useSite> }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const n = tl.boxes.length;
  const tmp = useMemo(() => new THREE.Object3D(), []);
  const start = useMemo(() => toTruckLocal(site, site.dock.x, 1.1, site.dock.z), [site]);
  const targets = useMemo(() => tl.boxes.map((b) => new THREE.Vector3((b.x + b.l / 2) * S, CHASSIS_Y + (b.y + b.h / 2) * S, (b.z + b.w / 2) * S)), [tl]);

  useLayoutEffect(() => {
    if (!mesh.current) return;
    const c = new THREE.Color();
    tl.boxes.forEach((b, i) => mesh.current!.setColorAt(i, c.set(itemColor(plan, b.item))));
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [tl, plan]);

  useFrame(() => {
    if (!mesh.current) return;
    const t = tRef.current;
    for (let i = 0; i < n; i++) {
      const b = tl.boxes[i];
      const k = (t - tl.boxStart[i]) / tl.flight;
      if (k <= 0) {
        tmp.scale.set(0, 0, 0);
        tmp.position.copy(start);
      } else {
        const e = Math.min(1, k);
        const ease = 1 - Math.pow(1 - e, 3);
        tmp.position.lerpVectors(start, targets[i], ease);
        tmp.position.y += Math.sin(Math.PI * e) * 1.1;
        tmp.scale.set(b.l * S - 0.01, b.h * S - 0.01, b.w * S - 0.01);
      }
      tmp.updateMatrix();
      mesh.current.setMatrixAt(i, tmp.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, Math.max(1, n)]} castShadow receiveShadow frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial roughness={0.75} />
    </instancedMesh>
  );
}

function overviewPose(site: ReturnType<typeof useSite>) {
  const span = Math.max(site.maxX - site.minX, site.maxZ - site.truckPos.z);
  const cx = (site.minX + site.maxX) / 2;
  return {
    pos: new THREE.Vector3(cx - span * 0.3, span * 0.8, site.truckPos.z - span * 0.5),
    target: new THREE.Vector3(cx, 0, (site.truckPos.z + site.maxZ) / 2),
  };
}

function CameraRig({ mode, site, tl, tRef }: { mode: CamMode; site: ReturnType<typeof useSite>; tl: Timeline; tRef: MutableRefObject<number> }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update: () => void } | null };
  const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  useEffect(() => {
    const cx = (site.minX + site.maxX) / 2;
    if (mode === 'overview') {
      // do pátio: caminhão em primeiro plano, galpão ao fundo
      goal.current = overviewPose(site);
    } else if (mode === 'dock') {
      // de fora, ao lado do caminhão, olhando a porta da doca (sem estantes no caminho)
      goal.current = {
        pos: new THREE.Vector3(site.dock.x - site.W / 2 - Math.max(6.5, site.L * 0.85), 4.5 + site.L * 0.3, site.wallZ - site.L * 0.35),
        target: new THREE.Vector3(site.dock.x, 1.4, site.wallZ - site.L * 0.5 + 0.5),
      };
    } else goal.current = null;
  }, [mode, site]);

  useFrame(() => {
    if (!controls) return;
    if (mode === 'follow') {
      const p = pickerAt(tl, tRef.current);
      const target = new THREE.Vector3(p.x, 1, p.z);
      controls.target.lerp(target, 0.12);
      // olhando ao longo do corredor (eixo x), acima das estantes
      const desired = target.clone().add(new THREE.Vector3(-7, site.height + 3, 0.5));
      camera.position.lerp(desired, 0.05);
      controls.update();
      return;
    }
    if (goal.current) {
      camera.position.lerp(goal.current.pos, 0.08);
      controls.target.lerp(goal.current.target, 0.08);
      controls.update();
      if (camera.position.distanceTo(goal.current.pos) < 0.05) goal.current = null; // libera para o usuário orbitar
    }
  });
  return null;
}

/** Avança o relógio da simulação. */
function Clock({ tRef, playing, speed, total, onTick }: {
  tRef: MutableRefObject<number>; playing: boolean; speed: number; total: number; onTick: (t: number) => void;
}) {
  const acc = useRef(0);
  useFrame((_, dt) => {
    if (!playing) return;
    tRef.current = Math.min(total, tRef.current + Math.min(dt, 0.1) * speed);
    acc.current += dt;
    if (acc.current > 0.1 || tRef.current >= total) { acc.current = 0; onTick(tRef.current); }
  });
  return null;
}

export interface SimSceneProps {
  wh: Warehouse; products: Product[]; orderIds: Set<number>; pickedIds: Set<number>;
  tl: Timeline; plan: LoadPlan | null; tRef: MutableRefObject<number>;
  playing: boolean; speed: number; onTick: (t: number) => void;
  camMode: CamMode; accent: string; primary: string; background: string;
}

export default function SimScene(p: SimSceneProps) {
  const site = useSite(p.wh, p.plan);
  const routePts = useMemo(() => p.tl.keys.map((k) => new THREE.Vector3(k.x, 0.08, k.z)), [p.tl]);
  const span = Math.max(site.maxX - site.minX, site.maxZ - site.truckPos.z);
  const t = p.tRef.current;
  const carried = p.tl.stops.filter((s) => t >= s.t1).length;
  const atDockOrLater = t >= p.tl.walkEnd;

  return (
    <Canvas shadows camera={{ position: overviewPose(site).pos.toArray(), fov: 45, far: 1000 }}>
      <color attach="background" args={[p.background]} />
      <fog attach="fog" args={[p.background, span * 1.6, span * 4]} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[span, span * 1.2, span * 0.4]} intensity={1.25} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-span} shadow-camera-right={span} shadow-camera-top={span} shadow-camera-bottom={-span} />
      <hemisphereLight args={['#fff4e6', '#2b1d14', 0.45]} />
      <OrbitControls makeDefault maxPolarAngle={Math.PI / 2.05} />
      <CameraRig mode={p.camMode} site={site} tl={p.tl} tRef={p.tRef} />
      <Clock tRef={p.tRef} playing={p.playing} speed={p.speed} total={p.tl.total} onTick={p.onTick} />

      <Yard site={site} />
      <Building site={site} wh={p.wh} />
      <Racks wh={p.wh} />
      {p.products.map((prod) => (
        <ProductBox key={prod.id} wh={p.wh} p={prod} accent={p.accent} onClick={() => undefined}
          state={p.orderIds.has(prod.id) ? (p.pickedIds.has(prod.id) ? 'dim' : 'highlight') : 'normal'} />
      ))}

      {routePts.length > 1 && <Line points={routePts} color={p.accent} lineWidth={3} dashed dashSize={0.5} gapSize={0.3} transparent opacity={atDockOrLater ? 0.25 : 0.9} />}
      <Picker tl={p.tl} tRef={p.tRef} accent={p.primary} carried={atDockOrLater ? 0 : carried} />

      {/* volumes conferidos aguardando na doca */}
      {atDockOrLater && p.tl.boxes.length > 0 && t < p.tl.boxStart[p.tl.boxStart.length - 1] && (
        <mesh position={[site.dock.x + 1.4, 0.45, site.dock.z]} castShadow>
          <boxGeometry args={[1.2, 0.9, 1]} />
          <meshStandardMaterial color="#c69c72" />
          <Edges color="#5c3d2e" />
        </mesh>
      )}

      {p.plan && (
        <group position={[site.truckPos.x, 0, site.truckPos.z]} rotation={[0, -Math.PI / 2, 0]}>
          <TruckBody truck={p.plan.truck} accent={p.primary} />
          <LoadingBoxes tl={p.tl} tRef={p.tRef} plan={p.plan} site={site} />
          <Html position={[site.L / 2, CHASSIS_Y + site.L * 0 + p.plan.truck.height * S + 0.6, site.W / 2]} center className="scene-label">
            {p.plan.truck.name} · {boxesLoaded(p.tl, t)}/{p.tl.boxes.length}
          </Html>
        </group>
      )}
    </Canvas>
  );
}
