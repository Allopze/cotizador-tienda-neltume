'use client';
import Link from 'next/link';
import {
  numeroNota,
  etiquetaComercial,
  etiquetaEstado,
  etiquetaOperativo,
  type ResumenCotizacion,
} from '@/negocio/estado';
import { pesos } from '@/negocio/precios';
import { Actividad } from '../actividad';
import { SIN_CLIENTE, SIN_NUMERO, estadoPago, fechaCorta, nombreProducto, plural } from '../formato';
import { PasosMini } from '../linea-pasos';
import estilos from './fila-historial.module.css';

/**
 * Una cotización del historial: el enlace que la abre, «Ver PDF» si tiene documento (como en la app) y «Duplicar».
 */
export function FilaHistorial({
  q,
  actual,
  duplicar,
  duplicando,
}: {
  q: ResumenCotizacion;
  actual: boolean;
  duplicar: (id: string) => void;
  duplicando: string | null;
}) {
  const autor = q.anuladaPor ?? q.aprobadaPor ?? q.emitidaPor ?? q.creadaPor;
  const vencida = q.vencida && q.estado === 'emitida';
  const pago = estadoPago(q);
  const nombre = `${q.numero ? `N° ${q.numero}` : SIN_NUMERO} de ${q.cliente.nombre || SIN_CLIENTE}`;
  return (
    <li>
      {/* Enlace y no botón: abre la cotización en el cotizador (también en otra pestaña). */}
      <Link
        href={`/?cotizacion=${encodeURIComponent(q.id)}`}
        scroll={false}
        className="history-fila"
        aria-current={actual ? 'true' : undefined}
      >
        <span className="history-number">
          {q.numero ? `N° ${q.numero}` : <span className="muted">{SIN_NUMERO}</span>}
          {q.origen ? <small>Revisión de N° {q.origen}</small> : null}
          {q.reemplazadaPor ? <small>Reemplazada por N° {q.reemplazadaPor}</small> : null}
        </span>
        <span className="history-client">
          {q.cliente.nombre || SIN_CLIENTE}
          <small>{[q.cliente.comuna || 'Sin comuna', q.cliente.proyecto].filter(Boolean).join(' · ')}</small>
          {q.productos && <small className="history-productos">{nombreProducto(q.productos)}</small>}
        </span>
        <span className="history-meta">
          {fechaCorta(q.fecha)}
          <small>
            {plural(q.items, 'ítem')}
            {q.pendientes ? ` · ${plural(q.pendientes, 'pendiente')}` : ''}
            {q.notas.length
              ? ` · ${q.notas.length > 1 ? 'Notas' : 'Nota'} ${q.notas.map((n) => `${numeroNota(n)}${n.anulada ? ' (anulada)' : ''}`).join(', ')}`
              : ''}
          </small>
          <small className="sr-only">Actualizada {fechaCorta(q.actualizada)}</small>
          {autor && <small className="sr-only">por {autor}</small>}
        </span>
        <span className="history-estado">
          <span className={`status ${q.estado}`}>{etiquetaEstado[q.estado]}</span>
          {vencida && <span className="status vencida">Vencida</span>}
          {q.estado === 'aprobada' && (q.facturacion?.documento ?? q.facturacion?.tipo) && (
            <span className="status facturacion-doc">
              {(q.facturacion?.documento ?? q.facturacion?.tipo) === 'factura' ? 'Factura' : 'Boleta'}
            </span>
          )}
          {(q.estado === 'borrador' || q.estado === 'emitida' || q.estado === 'aprobada') && (
            <PasosMini
              datos={{
                estado: q.estado,
                operacion: q.estadoOperativo ?? 'sin_pedido',
                notas: q.notas.filter((n) => !n.anulada).length,
                pagado: q.pagado ?? 0,
                total: q.total,
                facturada: q.facturacion?.estado === 'facturada',
              }}
            />
          )}
          {/* El texto de cada fase sigue en la fila para el lector de pantalla; a la vista va la mini-barra. */}
          <small className="sr-only">
            {etiquetaComercial[q.estadoComercial ?? (q.estado === 'emitida' ? 'enviada' : 'pendiente')]}
            {q.notas.length > 0 ? ` · ${etiquetaOperativo[q.estadoOperativo ?? 'pedido_generado']}` : ''}
          </small>
          {pago && <small>{pago}{q.pagado ? ` · ${pesos(q.pagado)}` : ''}</small>}
        </span>
        <strong>{pesos(q.total)}</strong>
        <span aria-hidden>›</span>
      </Link>
      <span className={estilos.acciones}>
        {q.pdf && (
          // El PDF emitido en una pestaña nueva, como «Ver» en los documentos de la cotización abierta.
          <a
            className="button secondary small"
            href={`/api/documento/${encodeURIComponent(q.pdf)}?ver=1`}
            target="_blank"
            rel="noopener"
            aria-label={`Ver PDF de la cotización ${nombre} en una pestaña nueva`}
          >
            Ver PDF <span aria-hidden>↗</span>
          </a>
        )}
        <button
          type="button"
          className="button secondary small"
          onClick={() => duplicar(q.id)}
          disabled={duplicando !== null}
          aria-label={`Duplicar cotización ${nombre}`}
        >
          {duplicando === q.id ? 'Duplicando…' : 'Duplicar'}
        </button>
      </span>
      <Actividad id={q.id} version={q.actualizada} />
    </li>
  );
}
