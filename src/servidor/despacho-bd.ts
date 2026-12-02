import type { Cotizacion, Despacho } from '../negocio/estado';

// El despacho de una cotización en sus columnas `despacho_*` de `cotizaciones`: lectura y escritura en un solo
// lugar. Los cuatro últimos campos (logística de Despachos) son de la migración v32.

/** Columnas `despacho_*` de una fila de `cotizaciones`. */
export interface ColumnasDespacho {
  despacho_direccion: string | null;
  despacho_transporte: string | null;
  despacho_entrega: string | null;
  despacho_destino: string | null;
  despacho_valor: number | null;
  despacho_huella: string | null;
  despacho_fecha_programada: string | null;
  despacho_guia: string | null;
  despacho_seguimiento: string | null;
  despacho_fecha_salida: string | null;
}

/** Nombres de las columnas de logística (v32), para las sentencias que las listan. */
export const COLUMNAS_LOGISTICA = [
  'despacho_fecha_programada',
  'despacho_guia',
  'despacho_seguimiento',
  'despacho_fecha_salida',
] as const;

/**
 * El despacho guardado, o null si la cotización no tiene ninguno. Los campos opcionales (huella y logística) solo
 * aparecen si tienen valor: así no cambia la forma del despacho de las cotizaciones que no los usan.
 */
export function despachoDesdeFila(f: ColumnasDespacho): Despacho | null {
  const algo =
    f.despacho_direccion || f.despacho_transporte || f.despacho_entrega || f.despacho_destino || f.despacho_valor !== null;
  if (!algo && !COLUMNAS_LOGISTICA.some((c) => f[c])) return null;
  return {
    direccion: f.despacho_direccion,
    transporte: f.despacho_transporte,
    entregaComprometida: f.despacho_entrega,
    destino: f.despacho_destino,
    valor: f.despacho_valor,
    ...(f.despacho_huella ? { huella: f.despacho_huella } : {}),
    ...(f.despacho_fecha_programada ? { fechaProgramada: f.despacho_fecha_programada } : {}),
    ...(f.despacho_guia ? { guia: f.despacho_guia } : {}),
    ...(f.despacho_seguimiento ? { seguimiento: f.despacho_seguimiento } : {}),
    ...(f.despacho_fecha_salida ? { fechaSalida: f.despacho_fecha_salida } : {}),
  };
}

/** Valores de las columnas `despacho_*` para guardar `q`. */
export function columnasDespacho(q: Pick<Cotizacion, 'despacho' | 'flete'>): ColumnasDespacho {
  const d = q.despacho;
  return {
    despacho_direccion: d?.direccion ?? null,
    despacho_transporte: d?.transporte ?? null,
    despacho_entrega: d?.entregaComprometida ?? null,
    despacho_destino: d?.destino ?? null,
    despacho_valor: d ? (d.valor ?? q.flete) : null,
    despacho_huella: d?.huella ?? null,
    despacho_fecha_programada: d?.fechaProgramada ?? null,
    despacho_guia: d?.guia ?? null,
    despacho_seguimiento: d?.seguimiento ?? null,
    despacho_fecha_salida: d?.fechaSalida ?? null,
  };
}
