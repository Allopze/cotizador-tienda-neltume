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
import { listarDespachos } from './repositorio-despachos';

// Despachos en CSV (GET /api/despachos?formato=csv): las filas con los filtros vigentes y en el mismo orden que la
// pantalla, por partes de `MAX_EXPORTACION` como el historial (409 `exportacion_por_partes` sin `parte`).

const sinCache = { 'Cache-Control': 'no-store' };
const fecha = (valor: string | null) => (valor ? diaMesAnio(valor) : null);

const COLUMNAS: [string, (f: FilaDespacho) => string | number | null][] = [
  ['Pedido', (f) => f.numero],
  ['Cliente', (f) => f.cliente.nombre],
  ['RUT', (f) => f.cliente.rut],
  ['Teléfono', (f) => f.cliente.telefono],
  ['Notas de pedido', (f) => f.notas.map(textoNotaFila).join(' / ') || null],
  ['Despacho a', (f) => f.despacho.direccion],
  ['Destino', (f) => f.despacho.destino],
  ['Transporte', (f) => f.despacho.transporte],
  ['Entrega comprometida', (f) => f.despacho.entregaComprometida],
  ['Fecha programada', (f) => fecha(f.despacho.fechaProgramada)],
  ['Guía', (f) => f.despacho.guia],
  ['Seguimiento', (f) => f.despacho.seguimiento],
  ['Salida', (f) => fecha(f.despacho.fechaSalida)],
  ['Etapa', (f) => f.etapa.etiqueta],
  ['Falta', (f) => f.etapa.falta],
  ['Avisos', (f) => f.etapa.indicadores.map((i) => etiquetaIndicador[i]).join(' · ') || null],
  ['Operación', (f) => etiquetaOperativo[f.estadoOperativo]],
  ['Facturación', (f) => textoFacturacionFila(f.facturacion)],
  ['Facturada', (f) => textoFacturada(f.facturacion)],
  ['Total', (f) => f.montos.total],
  ['Pagado', (f) => f.montos.pagado],
  ['Saldo', (f) => f.montos.saldo],
  ['Aprobada', (f) => fecha(f.aprobada)],
  ['Completada', (f) => fecha(f.completada)],
];

/**
 * Celda CSV (como la del historial): comillas cuando hace falta y un apóstrofo delante de textos que una planilla
 * leería como fórmula (=, +, -, @), para que abrir el archivo nunca ejecute nada.
 */
function celda(valor: string | number | null) {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'number') return String(valor);
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return /[";\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

export function csvDespachos(filas: FilaDespacho[]) {
  return [
    COLUMNAS.map(([titulo]) => celda(titulo)).join(';'),
    ...filas.map((f) => COLUMNAS.map(([, valor]) => celda(valor(f))).join(';')),
  ].join('\r\n');
}

/** El CSV de los pedidos con `filtros` (sin paginar), o la parte `parte` si pasan de `MAX_EXPORTACION`. */
export function respuestaCsvDespachos(
  db: Database.Database,
  filtros: FiltrosDespachos,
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
  return new Response(`﻿${csvDespachos(filas.slice(0, porParte))}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="despachos-${hoy}${sufijo}.csv"`,
      'X-Total-Pedidos': String(total),
      ...sinCache,
    },
  });
}
