'use client';
import Link from 'next/link';
import type { MouseEvent, ReactNode } from 'react';
import {
  textoFacturacionFila,
  textoFacturada,
  textoNotaFila,
  textoSalida,
  type FilaDespacho,
  type IndicadorDespacho,
} from '@/negocio/despachos';
import { sinTransportista } from '@/negocio/estado';
import { SIN_CLIENTE, SIN_NUMERO } from '../formato';
import { ChipIndicador, EtapaPuntos } from './etapa-puntos';

export const numeroPedido = (f: Pick<FilaDespacho, 'numero'>) => (f.numero ? `N° ${f.numero}` : SIN_NUMERO);
const tiene = (f: FilaDespacho, i: IndicadorDespacho) => f.etapa.indicadores.includes(i);
/** Un clic en un enlace o botón de la fila hace lo suyo: no abre además el panel. */
const desdeControl = (e: MouseEvent) => !!(e.target as HTMLElement).closest('a, button');

/** Notas de pedido de la fila, cada una con su PDF. */
function Notas({ fila }: { fila: FilaDespacho }) {
  if (!fila.notas.length) return null;
  return (
    <span className="desp-notas">
      {fila.notas.map((n, i) => (
        <span key={n.pdf}>
          {i > 0 && <span aria-hidden> · </span>}
          <a
            href={`/api/documento/${encodeURIComponent(n.pdf)}?ver=1`}
            target="_blank"
            rel="noopener"
            title="Ver PDF en una pestaña nueva"
          >
            {textoNotaFila(n)}
          </a>
        </span>
      ))}
    </span>
  );
}

/** «Boleta» / «Factura · Razón social · RUT» (con la dirección del receptor) / «Sin definir» con punto ámbar. */
function Facturacion({ fila }: { fila: FilaDespacho }) {
  const f = fila.facturacion;
  const facturada = textoFacturada(f);
  const lugar = f.documento === 'factura' ? [f.receptor?.direccion, f.receptor?.comuna].filter(Boolean).join(', ') : '';
  return (
    <>
      <span className={f.documento ? undefined : 'desp-punto-ambar'}>{textoFacturacionFila(f)}</span>
      {lugar && <small>{lugar}</small>}
      {facturada && <small>{facturada}</small>}
      {(tiene(fila, 'por_facturar') || tiene(fila, 'sin_datos_facturacion')) && (
        <span className="desp-chips">
          {tiene(fila, 'por_facturar') && <ChipIndicador indicador="por_facturar" />}
          {tiene(fila, 'sin_datos_facturacion') && <ChipIndicador indicador="sin_datos_facturacion" />}
        </span>
      )}
    </>
  );
}

const Despacho = ({ fila }: { fila: FilaDespacho }) => {
  const d = fila.despacho;
  const debajo = [d.destino, d.entregaComprometida].filter(Boolean).join(' · ');
  return (
    <>
      {d.direccion ? <span>{d.direccion}</span> : <span className="muted">Sin dirección</span>}
      {debajo && <small>{debajo}</small>}
    </>
  );
};

const Transporte = ({ fila }: { fila: FilaDespacho }) => (
  <>
    {sinTransportista(fila.despacho.transporte) ? (
      <span className="muted">Sin transportista</span>
    ) : (
      <span>{fila.despacho.transporte}</span>
    )}
    {fila.despacho.seguimiento && <small className="desp-mono">{fila.despacho.seguimiento}</small>}
  </>
);

const Guia = ({ fila }: { fila: FilaDespacho }) =>
  fila.despacho.guia ? (
    <span className="desp-mono">{fila.despacho.guia}</span>
  ) : tiene(fila, 'sin_guia') ? (
    <ChipIndicador indicador="sin_guia" />
  ) : (
    <span className="muted">—</span>
  );

const Salida = ({ fila }: { fila: FilaDespacho }) => (
  <>
    <span className={fila.despacho.fechaSalida || fila.despacho.fechaProgramada ? undefined : 'muted'}>
      {textoSalida(fila.despacho)}
    </span>
    {tiene(fila, 'atrasado') && <ChipIndicador indicador="atrasado" />}
  </>
);

interface Props {
  fila: FilaDespacho;
  abrir: (fila: FilaDespacho) => void;
  abierta: boolean;
}

/** Botón del número de pedido: abre el panel de gestión (la fila entera también, con el mouse). */
function BotonPedido({ fila, abrir, abierta }: Props) {
  return (
    <button
      type="button"
      className="desp-pedido"
      aria-haspopup="dialog"
      aria-expanded={abierta}
      onClick={() => abrir(fila)}
    >
      {numeroPedido(fila)}
    </button>
  );
}

/** Fila de la tabla (escritorio). */
export function FilaDespachoTabla(props: Props) {
  const { fila, abrir, abierta } = props;
  return (
    <tr
      className={abierta ? 'desp-fila-abierta' : undefined}
      onClick={(e) => {
        if (!desdeControl(e)) abrir(fila);
      }}
    >
      <td>
        <BotonPedido {...props} />
        <Notas fila={fila} />
      </td>
      <td>
        <span>{fila.cliente.nombre || SIN_CLIENTE}</span>
        {fila.cliente.telefono && <small>{fila.cliente.telefono}</small>}
      </td>
      <td>
        <Despacho fila={fila} />
      </td>
      <td>
        <Facturacion fila={fila} />
      </td>
      <td>
        <Transporte fila={fila} />
      </td>
      <td>
        <Guia fila={fila} />
      </td>
      <td className="desp-col-salida">
        <Salida fila={fila} />
      </td>
      <td className="desp-col-etapa">
        <EtapaPuntos etapa={fila.etapa} />
      </td>
      <td className="desp-col-acciones">
        <Link
          href={`/?cotizacion=${encodeURIComponent(fila.id)}`}
          scroll={false}
          className="desp-icono"
          aria-label={`Abrir cotización ${numeroPedido(fila)}`}
          title="Abrir cotización"
        >
          <span aria-hidden>↗</span>
        </Link>
      </td>
    </tr>
  );
}

const Linea = ({ etiqueta, children }: { etiqueta: string; children: ReactNode }) => (
  <div>
    <dt>{etiqueta}</dt>
    <dd>{children}</dd>
  </div>
);

/** Tarjeta del teléfono: número y cliente, etapa, y debajo despacho, facturación, transporte, guía y salida. */
export function TarjetaDespacho(props: Props) {
  const { fila, abrir, abierta } = props;
  return (
    <li
      className={`desp-tarjeta${abierta ? ' desp-fila-abierta' : ''}`}
      onClick={(e) => {
        if (!desdeControl(e)) abrir(fila);
      }}
    >
      <div className="desp-tarjeta-cabecera">
        <BotonPedido {...props} />
        <span className="desp-tarjeta-cliente">{fila.cliente.nombre || SIN_CLIENTE}</span>
      </div>
      <Notas fila={fila} />
      <EtapaPuntos etapa={fila.etapa} />
      <dl className="desp-tarjeta-datos">
        <Linea etiqueta="Despacho a">
          <Despacho fila={fila} />
        </Linea>
        <Linea etiqueta="Facturación">
          <Facturacion fila={fila} />
        </Linea>
        <Linea etiqueta="Transporte">
          <Transporte fila={fila} />
        </Linea>
        <Linea etiqueta="Guía">
          <Guia fila={fila} />
        </Linea>
        <Linea etiqueta="Salida">
          <Salida fila={fila} />
        </Linea>
      </dl>
    </li>
  );
}
