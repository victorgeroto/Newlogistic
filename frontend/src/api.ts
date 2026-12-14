import { create } from 'zustand';

export type Role = 'owner' | 'admin' | 'operator';
export interface User { id: number; company_id: number; name: string; email: string; role: Role }
export interface Company {
  id: number; name: string; slug: string; primary_color: string; accent_color: string;
  scene_background: string; logo_url: string | null;
}
export interface Warehouse {
  id: number; name: string; aisles: number; racks_per_aisle: number; levels: number;
  bay_width: number; bay_depth: number; level_height: number; aisle_width: number;
  floor_color: string; rack_color: string;
  product_count: number; divergences: number; open_orders: number;
}
export interface Product {
  id: number; warehouse_id: number; sku: string; name: string; category: string | null;
  aisle: number; rack: number; level: number; qty_system: number; qty_counted: number | null;
  counted_at: string | null; color: string | null;
}
export interface OrderItem { id: number; qty: number; product_id: number; sku: string; name: string; aisle: number; rack: number; level: number; qty_system: number }
export interface Order { id: number; code: string; status: 'open' | 'picked'; created_at: string; items: OrderItem[] }
export interface RouteResult { order: Order; stops: OrderItem[]; path: { x: number; z: number }[]; distance: number }
export interface Truck {
  id: number; name: string; length: number; width: number; height: number; max_weight: number;
  front_axle_x: number | null; rear_axle_x: number | null; front_axle_max: number | null; rear_axle_max: number | null; color: string;
}
export interface CargoItem {
  name: string; length: number; width: number; height: number; weight: number; qty: number;
  stop: number; rotate: boolean; upright: boolean; stackable: boolean; color: string | null;
}
export interface Placement { x: number; y: number; z: number; l: number; w: number; h: number; weight: number; item: number; name: string; stop: number; color: string | null; seq: number }
export interface PlanStats {
  totalUnits: number; placedUnits: number; volumeUsed: number; volumePct: number; weight: number; weightPct: number;
  loadLength: number; cog: { x: number; y: number; z: number } | null; cogLateralOffsetPct?: number;
  axles: { front: number; rear: number } | null; warnings: string[];
}
export interface LoadPlan {
  id?: number; name?: string; created_at?: string; truck: Truck; items: CargoItem[];
  placements: Placement[]; unplaced: { item: number; name: string; reason: string; count: number }[]; stats: PlanStats;
}

/**
 * A sessão vive num cookie httpOnly definido pelo servidor — o JavaScript nunca vê o token.
 * Aqui guardamos só os dados públicos do usuário e da empresa.
 */
interface Session {
  user: User | null; company: Company | null;
  set: (s: Partial<Pick<Session, 'user' | 'company'>>) => void;
  clear: () => void;
  logout: () => Promise<void>;
}

export const useSession = create<Session>((set) => ({
  user: null,
  company: null,
  set: (s) => set(s),
  clear: () => set({ user: null, company: null }),
  logout: async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    set({ user: null, company: null });
  },
}));

const OFFLINE = 'Não foi possível falar com o servidor. Verifique se o backend está rodando (npm run dev em /backend) e tente de novo.';

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: opts.method || (opts.body ? 'POST' : 'GET'),
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'fetch', // exigido pelo servidor (proteção CSRF)
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new Error(OFFLINE);
  }
  if (res.status === 401 && path !== '/auth/me' && path !== '/auth/login') useSession.getState().clear();
  if (res.status === 204) return undefined as T;
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json().catch(() => ({})) : {};
  // Resposta 5xx sem JSON = o proxy do Vite não alcançou a API (backend parado ou reiniciando)
  if (!res.ok && !isJson && res.status >= 500) throw new Error(OFFLINE);
  if (!res.ok) throw new Error((data as { error?: string }).error || `Erro ${res.status}`);
  return data as T;
}

export const canManage = (u: User | null) => !!u && (u.role === 'owner' || u.role === 'admin');
