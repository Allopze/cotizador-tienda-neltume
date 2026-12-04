import { etiquetaEstado, etiquetaOperativo, nombreFabrica, type ResumenCotizacion } from '../negocio/estado';
import { fechaLocal } from '../negocio/vigencia';
import { archivoPlanilla, csvDe, type Columna, type FormatoPlanilla, type TipoColumna } from './planilla';

/**
 * Filas por archivo. Un listado más largo no se corta: se descarga por partes de este tamaño (`partesExportacion`),
 * o se acota con los filtros de fecha.
 */
export const MAX_EXPORTACION = 5000;

/** Cuántos archivos hacen falta para `total` filas, con `porParte` filas cada uno (al menos uno, aunque esté vacío). */
export function partesExportacion(total: number, porParte = MAX_EXPORTACION) {
  return Math.max(1, Math.ceil(total / porParte));
}

/**
 * Saldo y facturación solo tienen sentido en una venta: una cotización aprobada. En un borrador, una emitida, una
 * reemplazada o una anulada nadie debe ese total ni hay nada que facturar, así que esas celdas quedan vacías.
 */
const deVenta = <T>(q: ResumenCotizacion, valor: () => T) => (q.estado === 'aprobada' ? valor() : null);

const col = (titulo: string, valor: (q: ResumenCotizacion) => string | number | null, tipo?: TipoColumna): Columna<ResumenCotizacion> => ({
  titulo,
  valor,
  tipo,
});

const COLUMNAS: Columna<ResumenCotizacion>[] = [
  col('N°', (q) => q.numero, 'numero'),
  col('Estado', (q) => etiquetaEstado[q.estado]),
  col('Fecha', (q) => fechaLocal(q.fecha), 'fecha'),
  col('Emisión', (q) => (q.fechaEmision ? fechaLocal(q.fechaEmision) : null), 'fecha'),
  col('Vence', (q) => q.vence, 'fecha'),
  col('Vencida', (q) => (q.vencida ? 'Sí' : '')),
  col('Cliente', (q) => q.cliente.nombre),
  col('RUT', (q) => q.cliente.rut),
  col('Giro', (q) => q.cliente.giro),
  col('Teléfono', (q) => q.cliente.telefono),
  col('Dirección', (q) => q.cliente.direccion),
  col('Comuna', (q) => q.cliente.comuna),
  col('Proyecto', (q) => q.cliente.proyecto),
  col('Productos', (q) => q.productos),
  col('Ítems', (q) => q.items, 'numero'),
  col('Pendientes', (q) => q.pendientes, 'numero'),
  col('Subtotal', (q) => q.subtotal, 'pesos'),
  col('Descuento %', (q) => q.descuento || 0, 'decimal'),
  col('Descuento $', (q) => q.descuentoMonto, 'pesos'),
  col('Flete', (q) => q.flete, 'pesos'),
  col('Neto', (q) => q.neto, 'pesos'),
  col('IVA', (q) => q.iva, 'pesos'),
  col('Total', (q) => q.total, 'pesos'),
  col('Pagado', (q) => q.pagado ?? 0, 'pesos'),
  col('Saldo', (q) => deVenta(q, () => q.saldoPendiente ?? Math.max(0, q.total - (q.pagado ?? 0))), 'pesos'),
  col('Operación', (q) => etiquetaOperativo[q.estadoOperativo ?? 'sin_pedido']),
  col('Facturación', (q) => deVenta(q, () => (q.facturacion?.estado === 'facturada' ? 'Facturada' : 'Pendiente'))),
  col('Documento', (q) =>
    deVenta(q, () => {
      const d = q.facturacion?.documento ?? q.facturacion?.tipo;
      return d === 'factura' ? 'Factura' : d === 'boleta' ? 'Boleta' : null;
    }),
  ),
  col('Razón social', (q) => deVenta(q, () => q.facturacion?.receptor?.razonSocial ?? null)),
  col('RUT receptor', (q) => deVenta(q, () => q.facturacion?.receptor?.rut ?? null)),
  col('Giro receptor', (q) => deVenta(q, () => q.facturacion?.receptor?.giro ?? null)),
  col('Dirección receptor', (q) => deVenta(q, () => q.facturacion?.receptor?.direccion ?? null)),
  col('Revisión de', (q) => q.origen, 'numero'),
  col('Reemplazada por', (q) => q.reemplazadaPor, 'numero'),
  // Una cotización con notas para las dos fábricas las lista juntas, en el mismo orden en ambas columnas.
  col('Nota de pedido', (q) => (q.notas.length ? q.notas.map((n) => `${n.numero}${n.anulada ? ' (anulada)' : ''}`).join(' / ') : null)),
  col('Fábrica', (q) => (q.notas.some((n) => n.fabrica) ? q.notas.map((n) => (n.fabrica ? nombreFabrica[n.fabrica] : 'Sin asignar')).join(' / ') : null)),
  col('Creada por', (q) => q.creadaPor),
  col('Emitida por', (q) => q.emitidaPor),
  col('Aprobada por', (q) => q.aprobadaPor),
  col('Anulada por', (q) => q.anuladaPor),
];

/** El CSV de siempre (solo para las apps ya instaladas que lo piden): separador «;» y líneas «\r\n». */
export const csvCotizaciones = (filas: ResumenCotizacion[]) => csvDe(COLUMNAS, filas);

/** Las cotizaciones en el formato pedido: Excel (.xlsx) o, para una app antigua, CSV. */
export const archivoCotizaciones = (formato: FormatoPlanilla, filas: ResumenCotizacion[]) =>
  archivoPlanilla(formato, 'Cotizaciones', COLUMNAS, filas);
