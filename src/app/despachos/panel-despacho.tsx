'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { textoNotaFila, type FilaDespacho, type RespuestaDespachos } from '@/negocio/despachos';
import { despachoEditable, etiquetaEtapa } from '@/negocio/estado';
import { Actividad } from '../actividad';
import type { Avisar } from '../avisos';
import type { Detalle, Resultado } from '../contrato';
import { Dialogo, useConfirmacion } from '../dialogo';
import { useRetroceso } from '../dialogos-cotizacion';
import { fechaLarga } from '../formato';
import { LogisticaDespacho, type CambiosLogistica } from '../logistica-despacho';
import { codigoDe, esSilencioso, mensajeDe, pedirJSON } from '../solicitud';
import { DatosDespacho } from './datos-despacho';
import { EtapaGestion } from './etapa-gestion';
import { FacturacionDespacho } from './facturacion-despacho';
import { numeroPedido } from './fila-despacho';
import './gestion.css';

/** Comentarios internos que se muestran en el panel (los más recientes primero). */
const COMENTARIOS_VISIBLES = 5;

interface Props {
  fila: FilaDespacho;
  transportistas: string[];
  /** La fila releída después de una acción: el listado la reemplaza. */
  alCambiar: (fila: FilaDespacho) => void;
  alCerrar: () => void;
  avisar: Avisar;
}

const Seccion = ({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) => (
  <section className="desp-seccion" aria-labelledby={id}>
    <h3 id={id}>{titulo}</h3>
    {children}
  </section>
);

/**
 * Panel de gestión de un pedido (lateral en escritorio, a pantalla completa en el teléfono): etapa y acción
 * principal, despacho y logística, facturación, notas de pedido y comentarios internos. Cada acción se envía con la
 * versión de la cotización y, al responder, se relee solo esta fila.
 */
export function PanelDespacho({ fila, transportistas, alCambiar, alCerrar, avisar }: Props) {
  const [detalle, setDetalle] = useState<Detalle | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [confirmar, confirmacion] = useConfirmacion();
  const [pedirRetroceso, dialogoRetroceso] = useRetroceso();
  const id = fila.id;
  const cotizacion = detalle?.cotizacion ?? null;

  const leerCotizacion = useCallback(
    (signal?: AbortSignal) =>
      pedirJSON<Detalle>(`/api/accion?id=${encodeURIComponent(id)}`, { signal, cache: 'no-store' }).then(setDetalle),
    [id],
  );
  const leerFila = useCallback(async () => {
    const r = await pedirJSON<RespuestaDespachos>(`/api/despachos?id=${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (r.filas[0]) alCambiar(r.filas[0]);
  }, [id, alCambiar]);
  // Al abrir se releen la cotización y la fila: otra persona pudo avanzar el pedido desde la última carga del listado.
  useEffect(() => {
    const control = new AbortController();
    leerCotizacion(control.signal).catch((e) => {
      if (!esSilencioso(e)) setError(mensajeDe(e));
    });
    leerFila().catch(() => {});
    return () => control.abort();
  }, [leerCotizacion, leerFila]);

  /** Una acción sobre el pedido con su versión; el error del servidor se muestra tal cual. */
  async function ejecutar(accion: Record<string, unknown>) {
    if (!cotizacion || ocupado) return false;
    setOcupado(true);
    setError('');
    try {
      const r = await pedirJSON<Resultado>('/api/accion', {
        json: { ...accion, id, actualizada: cotizacion.actualizada },
      });
      setDetalle((d) => d && { ...d, cotizacion: r.cotizacion });
      await leerFila().catch((e) => {
        if (!esSilencioso(e)) avisar('error', mensajeDe(e), { clave: 'despachos' });
      });
      return true;
    } catch (e) {
      if (esSilencioso(e)) return false;
      setError(mensajeDe(e));
      // Otra persona cambió el pedido: se releen la cotización y la fila para seguir desde lo vigente.
      if (codigoDe(e) === 'version_obsoleta') await Promise.all([leerCotizacion(), leerFila()]).catch(() => {});
      return false;
    } finally {
      setOcupado(false);
    }
  }
  const guardarLogistica = (cambios: CambiosLogistica) => ejecutar({ tipo: 'logistica_despacho', ...cambios });

  const [comentario, setComentario] = useState('');
  async function comentar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!comentario.trim()) return;
    if (await ejecutar({ tipo: 'comentario', texto: comentario.trim() })) setComentario('');
  }
  const comentarios = (cotizacion?.comentariosInternos ?? []).slice(-COMENTARIOS_VISIBLES).reverse();
  const completada = fila.estadoOperativo === 'completada';
  const titulo = `Pedido ${numeroPedido(fila)}`;

  return (
    <>
      <Dialogo abierto alCerrar={alCerrar} titulo={titulo} className="desp-panel" cerrable={!ocupado}>
        <div className="desp-panel-cuerpo" aria-busy={ocupado}>
          {error && (
            <p className="campo-error desp-error" role="alert">
              {error}
            </p>
          )}
          <Seccion id="desp-etapa" titulo="Etapa">
            <EtapaGestion
              fila={fila}
              cotizacion={cotizacion}
              ocupado={ocupado || !cotizacion}
              ejecutar={ejecutar}
              confirmar={confirmar}
              pedirRetroceso={pedirRetroceso}
              transportistas={transportistas}
            />
          </Seccion>
          <Seccion id="desp-despacho" titulo="Despacho">
            <DatosDespacho
              despacho={fila.despacho}
              editable={despachoEditable({ estado: 'aprobada', estadoOperativo: fila.estadoOperativo })}
              ocupado={ocupado || !cotizacion}
              transportistas={transportistas}
              ejecutar={ejecutar}
            />
            <LogisticaDespacho
              valores={fila.despacho}
              editable={!completada}
              ocupado={ocupado || !cotizacion}
              guardar={guardarLogistica}
            />
          </Seccion>
          <Seccion id="desp-facturacion" titulo="Facturación">
            <FacturacionDespacho fila={fila} cotizacion={cotizacion} ocupado={ocupado || !cotizacion} ejecutar={ejecutar} />
          </Seccion>
          <Seccion id="desp-notas" titulo="Notas de pedido">
            <ul className="desp-lista-notas">
              {fila.notas.map((n) => (
                <li key={n.pdf}>
                  <span>
                    <strong>{textoNotaFila(n)}</strong>
                    <small>{etiquetaEtapa[n.etapa]}</small>
                  </span>
                  <a
                    className="button secondary small"
                    href={`/api/documento/${encodeURIComponent(n.pdf)}?ver=1`}
                    target="_blank"
                    rel="noopener"
                    aria-label={`Ver PDF de la ${textoNotaFila(n)} en una pestaña nueva`}
                  >
                    Ver PDF <span aria-hidden>↗</span>
                  </a>
                </li>
              ))}
            </ul>
          </Seccion>
          <Seccion id="desp-comentarios" titulo="Comentarios internos">
            {cotizacion &&
              (comentarios.length ? (
                <ul className="desp-comentarios">
                  {comentarios.map((c) => (
                    <li key={c.id}>
                      <small>
                        {fechaLarga(c.fecha)} · {c.usuario ?? 'Equipo'}
                      </small>
                      <span>{c.texto}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Sin comentarios.</p>
              ))}
            <form className="desp-comentar" onSubmit={(e) => void comentar(e)}>
              <label>
                <span className="sr-only">Comentario interno</span>
                <textarea
                  value={comentario}
                  onChange={(e) => setComentario(e.target.value)}
                  rows={2}
                  maxLength={2000}
                  placeholder="Escribe un comentario interno"
                  disabled={ocupado || !cotizacion}
                />
              </label>
              <button type="submit" className="button secondary small" disabled={ocupado || !cotizacion || !comentario.trim()}>
                Agregar comentario
              </button>
            </form>
          </Seccion>
          <div className="desp-panel-pie">
            <Link href={`/?cotizacion=${encodeURIComponent(id)}`} scroll={false} className="button secondary">
              Abrir cotización
            </Link>
          </div>
          {cotizacion && <Actividad id={id} version={cotizacion.actualizada} />}
        </div>
      </Dialogo>
      {confirmacion}
      {dialogoRetroceso}
    </>
  );
}
