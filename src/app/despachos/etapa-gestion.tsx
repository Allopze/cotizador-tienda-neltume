'use client';
import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { MARCA_TRANSPORTISTA, type FilaDespacho } from '@/negocio/despachos';
import { rangoFechaOperacion, retrocesoOperativo, sinTransportista, type Cotizacion } from '@/negocio/estado';
import { fechaLocal } from '@/negocio/vigencia';
import type { OpcionesConfirmacion } from '../dialogo';
import { antesDeNavegar } from '../memoria-pantalla';
import { ChipIndicador, EtapaLinea } from './etapa-puntos';

interface Props {
  fila: FilaDespacho;
  /** La cotización completa: el retroceso necesita sus notas y pagos. Null mientras se lee. */
  cotizacion: Cotizacion | null;
  ocupado: boolean;
  ejecutar: (accion: Record<string, unknown>) => Promise<boolean>;
  confirmar: (o: OpcionesConfirmacion) => Promise<boolean>;
  pedirRetroceso: (d: { desde: string; hasta: string }) => Promise<{ motivo: string } | null>;
  transportistas: string[];
}

/**
 * Etapa del pedido con una sola acción principal, la que manda el servidor en la fila (`etapa.accion`): se
 * confirma con sus textos y envía `operacion`; «Registrar pago» abre la cotización. «Volver al paso anterior» queda
 * como acción secundaria, con motivo.
 */
export function EtapaGestion({ fila, cotizacion, ocupado, ejecutar, confirmar, pedirRetroceso, transportistas }: Props) {
  const router = useRouter();
  const [registrando, setRegistrando] = useState(false);
  const accion = fila.etapa.accion;
  const previo = cotizacion ? retrocesoOperativo(cotizacion) : null;

  async function principal() {
    if (!accion || ocupado) return;
    if (accion.paso === 'pago') {
      antesDeNavegar();
      router.push(`/?cotizacion=${encodeURIComponent(fila.id)}`, { scroll: false });
      return;
    }
    if (accion.paso === 'despachada') return setRegistrando(true);
    const ok =
      !accion.titulo ||
      (await confirmar({
        titulo: accion.titulo,
        mensaje: <p>{accion.confirmacion}</p>,
        aceptar: accion.etiqueta,
        eyebrow: 'OPERACIÓN',
      }));
    if (ok) await ejecutar({ tipo: 'operacion', paso: accion.paso, ...(accion.fabrica ? { fabrica: accion.fabrica } : {}) });
  }
  async function volverAtras() {
    if (!previo || ocupado) return;
    const r = await pedirRetroceso({ desde: previo.desde, hasta: previo.hasta });
    if (r) await ejecutar({ tipo: 'retroceder_operacion', motivo: r.motivo });
  }

  return (
    <>
      <EtapaLinea etapa={fila.etapa} />
      <p className="desp-falta">
        <b>{fila.etapa.etiqueta}</b> · {fila.etapa.falta}
      </p>
      {fila.etapa.indicadores.length > 0 && (
        <p className="desp-chips">
          {fila.etapa.indicadores.map((i) => (
            <ChipIndicador key={i} indicador={i} />
          ))}
        </p>
      )}
      {registrando && accion?.paso === 'despachada' ? (
        <RegistrarDespacho
          fila={fila}
          ocupado={ocupado}
          transportistas={transportistas}
          confirmar={confirmar}
          ejecutar={ejecutar}
          cancelar={() => setRegistrando(false)}
          titulo={accion.titulo}
          confirmacion={accion.confirmacion}
        />
      ) : (
        (accion || previo) && (
          <div className="desp-acciones">
            {accion && (
              <button type="button" className="button primary" disabled={ocupado} onClick={() => void principal()}>
                {accion.etiqueta}
              </button>
            )}
            {previo && (
              <button type="button" className="button secondary small" disabled={ocupado} onClick={() => void volverAtras()}>
                Volver al paso anterior
              </button>
            )}
          </div>
        )
      )}
    </>
  );
}

/**
 * «Registrar despacho»: transportista (obligatorio, con las sugerencias de Ajustes), fecha de salida (hoy por
 * omisión), guía y seguimiento opcionales. Envía una sola `operacion` «despachada» con todo.
 */
function RegistrarDespacho({
  fila,
  ocupado,
  transportistas,
  confirmar,
  ejecutar,
  cancelar,
  titulo,
  confirmacion,
}: Pick<Props, 'fila' | 'ocupado' | 'transportistas' | 'confirmar' | 'ejecutar'> & {
  cancelar: () => void;
  titulo: string | null;
  confirmacion: string | null;
}) {
  const id = useId();
  const rango = rangoFechaOperacion(fila.aprobada);
  const [transporte, setTransporte] = useState(() =>
    sinTransportista(fila.despacho.transporte) ? '' : (fila.despacho.transporte ?? ''),
  );
  const [fecha, setFecha] = useState(() => fechaLocal(new Date()));
  const [guia, setGuia] = useState(fila.despacho.guia ?? '');
  const [seguimiento, setSeguimiento] = useState(fila.despacho.seguimiento ?? '');
  const [error, setError] = useState('');

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (ocupado) return;
    const nombre = transporte.trim();
    if (sinTransportista(nombre)) {
      setError('Indica el transportista.');
      document.getElementById(`${id}-transportista`)?.focus();
      return;
    }
    const ok = await confirmar({
      titulo: titulo ?? 'Registrar despacho',
      mensaje: <p>{(confirmacion ?? '').replace(MARCA_TRANSPORTISTA, nombre)}</p>,
      aceptar: 'Registrar despacho',
      eyebrow: 'OPERACIÓN',
    });
    if (!ok) return;
    if (
      await ejecutar({
        tipo: 'operacion',
        paso: 'despachada',
        despacho: { transporte: nombre },
        ...(fecha ? { fecha } : {}),
        ...(guia.trim() ? { guia: guia.trim() } : {}),
        ...(seguimiento.trim() ? { seguimiento: seguimiento.trim() } : {}),
      })
    )
      cancelar();
  }

  return (
    <form className="desp-registrar" onSubmit={(e) => void enviar(e)} noValidate>
      <div className="ia-field">
        <label htmlFor={`${id}-transportista`}>Transportista</label>
        <input
          id={`${id}-transportista`}
          list={`${id}-sugerencias`}
          value={transporte}
          onChange={(e) => {
            setTransporte(e.target.value);
            setError('');
          }}
          maxLength={120}
          autoComplete="off"
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          disabled={ocupado}
        />
        <datalist id={`${id}-sugerencias`}>
          {transportistas.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        {error && (
          <small id={`${id}-error`} className="campo-error" role="alert">
            {error}
          </small>
        )}
      </div>
      <label className="ia-field">
        <span>Fecha de salida</span>
        <input
          type="date"
          value={fecha}
          min={rango.min ?? undefined}
          max={rango.max}
          onChange={(e) => setFecha(e.target.value)}
          disabled={ocupado}
        />
      </label>
      <label className="ia-field">
        <span>N° de guía (opcional)</span>
        <input value={guia} onChange={(e) => setGuia(e.target.value)} maxLength={30} autoComplete="off" disabled={ocupado} />
      </label>
      <label className="ia-field">
        <span>N° de seguimiento (opcional)</span>
        <input
          value={seguimiento}
          onChange={(e) => setSeguimiento(e.target.value)}
          maxLength={60}
          autoComplete="off"
          disabled={ocupado}
        />
      </label>
      <div className="desp-form-acciones">
        <button type="submit" className="button primary" disabled={ocupado}>
          Registrar despacho
        </button>
        <button type="button" className="button secondary small" onClick={cancelar} disabled={ocupado}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
