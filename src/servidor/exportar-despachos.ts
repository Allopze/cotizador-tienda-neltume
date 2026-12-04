import type Database from 'better-sqlite3';
import {
  diaMesAnio,
  etiquetaIndicador,
  textoFacturacionFila,
  textoFacturada,
  textoNotaFila,
  type FilaDespacho,
  type FiltrosDespachos,
} from '../negocio/despachos';
import { etiquetaOperativo } from '../negocio/estado';
import { fechaLocal } from '../negocio/vigencia';
import { MAX_EXPORTACION, partesExportacion } from './exportar';
import { archivoPlanilla, csvDe, type Columna, type FormatoPlanilla, type TipoColumna } from './planilla';
import { listarDespachos } from './repositorio-despachos';

// Despachos en Excel (GET /api/despachos?formato=xlsx): las filas con los filtros vigentes y en el mismo orden que la
// pantalla, por partes de `MAX_EXPORTACION` como el historial (409 `exportacion_por_partes` sin `parte`). El CSV
// (`formato=csv`) sigue solo para las apps ya instaladas.

const sinCache = { 'Cache-Control': 'no-store' };
/** El día `AAAA-MM-DD` de una fecha o de un instante (hora de Chile): Excel lo muestra como fecha. */
const fecha = (valor: string | null) => (valor ? (/^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : fechaLocal(valor)) : null);
const col = (titulo: string, valor: (f: FilaDespacho) => string | number | null, tipo?: TipoColumna): Columna<FilaDespacho> => ({
  titulo,
  valor,
  tipo,
});

const COLUMNAS: Columna<FilaDespacho>[] = [
  col('Pedido', (f) => f.numero, 'numero'),
  col('Cliente', (f) => f.cliente.nombre),
  col('RUT', (f) => f.cliente.rut),
  col('Teléfono', (f) => f.cliente.telefono),
  col('Notas de pedido', (f) => f.notas.map(textoNotaFila).join(' / ') || null),
  col('Despacho a', (f) => f.despacho.direccion),
  col('Destino', (f) => f.despacho.destino),
  col('Transporte', (f) => f.despacho.transporte),
  col('Entrega comprometida', (f) => f.despacho.entregaComprometida),
  col('Fecha programada', (f) => fecha(f.despacho.fechaProgramada), 'fecha'),
  col('Guía', (f) => f.despacho.guia),
  col('Seguimiento', (f) => f.despacho.seguimiento),
  col('Salida', (f) => fecha(f.despacho.fechaSalida), 'fecha'),
  col('Etapa', (f) => f.etapa.etiqueta),
  col('Falta', (f) => f.etapa.falta),
  col('Avisos', (f) => f.etapa.indicadores.map((i) => etiquetaIndicador[i]).join(' · ') || null),
  col('Operación', (f) => etiquetaOperativo[f.estadoOperativo]),
  col('Facturación', (f) => textoFacturacionFila(f.facturacion)),
  col('Facturada', (f) => textoFacturada(f.facturacion)),
  col('Total', (f) => f.montos.total, 'pesos'),
  col('Pagado', (f) => f.montos.pagado, 'pesos'),
  col('Saldo', (f) => f.montos.saldo, 'pesos'),
  col('Aprobada', (f) => fecha(f.aprobada), 'fecha'),
  col('Completada', (f) => fecha(f.completada), 'fecha'),
];

/** El CSV de siempre (solo para las apps ya instaladas que lo piden): las fechas como «dd-mm-aaaa». */
export const csvDespachos = (filas: FilaDespacho[]) => csvDe(COLUMNAS, filas, diaMesAnio);

/** El archivo de los pedidos con `filtros` (sin paginar), o la parte `parte` si pasan de `MAX_EXPORTACION`. */
export function respuestaDespachos(
  db: Database.Database,
  filtros: FiltrosDespachos,
  formato: FormatoPlanilla,
  parte?: number,
  hoy = fechaLocal(new Date()),
) {
  const porParte = MAX_EXPORTACION;
  const { total } = listarDespachos(db, { ...filtros, pagina: 1, porPagina: 1 }, hoy);
  const partes = partesExportacion(total, porParte);
  const detalle = { total, partes, porParte };
  if (parte === undefined && partes > 1)
    return Response.json(
      {
        error: `Hay ${total.toLocaleString('es-CL')} pedidos con estos filtros y un archivo admite ${porParte.toLocaleString('es-CL')}. Descárgalos en ${partes} partes o acota las fechas.`,
        codigo: 'exportacion_por_partes',
        detalle,
      },
      { status: 409, headers: sinCache },
    );
  const numeroParte = parte ?? 1;
  if (numeroParte > partes)
    return Response.json(
      { error: `El listado tiene ${partes === 1 ? 'una parte' : `${partes} partes`}.`, codigo: 'solicitud_invalida', detalle },
      { status: 400, headers: sinCache },
    );
  // Páginas que dividen exacto la parte: la parte N empieza en la fila (N − 1) × porParte.
  const porPagina = Math.min(200, porParte);
  const filas: FilaDespacho[] = [];
  for (let pagina = ((numeroParte - 1) * porParte) / porPagina + 1; filas.length < porParte; pagina++) {
    const p = listarDespachos(db, { ...filtros, pagina, porPagina }, hoy);
    filas.push(...p.filas);
    if (p.filas.length < porPagina) break;
  }
  const sufijo = partes > 1 ? `-parte-${numeroParte}-de-${partes}` : '';
  const archivo = archivoPlanilla(formato, 'Despachos', COLUMNAS, filas.slice(0, porParte), diaMesAnio);
  return new Response(archivo.cuerpo, {
    headers: {
      'Content-Type': archivo.tipo,
      'Content-Disposition': `attachment; filename="despachos-${hoy}${sufijo}.${archivo.extension}"`,
      'X-Total-Pedidos': String(total),
      ...sinCache,
    },
  });
}
