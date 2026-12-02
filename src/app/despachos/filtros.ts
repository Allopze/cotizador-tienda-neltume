import { FABRICAS, type Fabrica } from '@/negocio/estado';
import {
  ETAPAS_FILTRO,
  ORDENES_DESPACHOS,
  POR_PAGINA_DESPACHOS,
  type FiltroEtapa,
  type OrdenDespachos,
} from '@/negocio/despachos';

// Filtros de Despachos: viajan en la URL de la pantalla (`/despachos?etapa=produccion&atrasados=true`) y se pasan tal
// cual a `GET /api/despachos`. Un valor que no se reconoce se ignora (un enlace viejo abre la vista por omisión).

export interface FiltrosPantalla {
  q: string;
  etapa: FiltroEtapa[];
  fabrica: Fabrica | '';
  transportista: string;
  desde: string;
  hasta: string;
  atrasados: boolean;
  sinGuia: boolean;
  porFacturar: boolean;
  completados: boolean;
  orden: OrdenDespachos;
  pagina: number;
}

export const SIN_FILTROS: FiltrosPantalla = {
  q: '',
  etapa: [],
  fabrica: '',
  transportista: '',
  desde: '',
  hasta: '',
  atrasados: false,
  sinGuia: false,
  porFacturar: false,
  completados: false,
  orden: 'prioridad',
  pagina: 1,
};

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const BANDERAS = ['atrasados', 'sinGuia', 'porFacturar', 'completados'] as const;
/** Las banderas van como `true` (lo que acepta la API); un enlace escrito a mano con `1` también vale. */
const si = (v: string | null) => v === 'true' || v === '1';

/** Filtros desde los parámetros de la URL. */
export function leerFiltros(p: { get(nombre: string): string | null }): FiltrosPantalla {
  const etapas = (p.get('etapa') ?? '').split(',');
  const fabrica = p.get('fabrica');
  const orden = p.get('orden');
  const pagina = Number(p.get('pagina'));
  const fecha = (nombre: string) => {
    const v = p.get(nombre) ?? '';
    return FECHA.test(v) ? v : '';
  };
  return {
    q: (p.get('q') ?? '').slice(0, 200),
    etapa: ETAPAS_FILTRO.filter((e) => etapas.includes(e)),
    fabrica: FABRICAS.includes(fabrica as Fabrica) ? (fabrica as Fabrica) : '',
    transportista: (p.get('transportista') ?? '').slice(0, 120),
    desde: fecha('desde'),
    hasta: fecha('hasta'),
    atrasados: si(p.get('atrasados')),
    sinGuia: si(p.get('sinGuia')),
    porFacturar: si(p.get('porFacturar')),
    completados: si(p.get('completados')),
    orden: ORDENES_DESPACHOS.includes(orden as OrdenDespachos) ? (orden as OrdenDespachos) : 'prioridad',
    pagina: Number.isInteger(pagina) && pagina > 1 ? pagina : 1,
  };
}

/** Parámetros de la URL (y de la API): solo lo que se aparta de la vista por omisión. */
export function parametrosFiltros(f: FiltrosPantalla) {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.etapa.length) p.set('etapa', f.etapa.join(','));
  if (f.fabrica) p.set('fabrica', f.fabrica);
  if (f.transportista) p.set('transportista', f.transportista);
  if (f.desde) p.set('desde', f.desde);
  if (f.hasta) p.set('hasta', f.hasta);
  for (const b of BANDERAS) if (f[b]) p.set(b, 'true');
  if (f.orden !== 'prioridad') p.set('orden', f.orden);
  if (f.pagina > 1) p.set('pagina', String(f.pagina));
  return p;
}

/** `GET /api/despachos` con los filtros de la pantalla. */
export function urlListado(f: FiltrosPantalla) {
  const p = parametrosFiltros(f);
  p.set('pagina', String(f.pagina));
  p.set('porPagina', String(POR_PAGINA_DESPACHOS));
  return `/api/despachos?${p}`;
}

/** Hay algo que acota el listado (el orden y la página no cuentan). */
export const hayFiltros = (f: FiltrosPantalla) =>
  !!(f.q.trim() || f.etapa.length || f.fabrica || f.transportista || f.desde || f.hasta || BANDERAS.some((b) => f[b]));

/** Columnas que se ordenan, con la clave de `orden`. */
export const COLUMNAS_ORDEN = { Pedido: 'pedido', Cliente: 'cliente', Salida: 'salida', Etapa: 'etapa' } as const;
export type ColumnaOrden = (typeof COLUMNAS_ORDEN)[keyof typeof COLUMNAS_ORDEN];

/** Ascendente → descendente → orden por omisión. */
export function siguienteOrden(actual: OrdenDespachos, columna: ColumnaOrden): OrdenDespachos {
  if (actual === columna) return `-${columna}`;
  if (actual === `-${columna}`) return 'prioridad';
  return columna;
}
