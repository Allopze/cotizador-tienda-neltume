'use client';
import { useEffect, useRef, useState } from 'react';
import { despachoEditable, sinTransportista, type Cotizacion } from '@/negocio/estado';
import { pesos } from '@/negocio/precios';
import { exigeReceptor, muestraReceptor } from '@/negocio/receptor';
import { esStarken } from '@/negocio/starken';
import { CampoEditable } from './campo-editable';
import type { AccionesPanel } from './cotizacion-panel';
import type { Despacho } from './contrato';
import { CotizarStarken } from './cotizar-starken';
import { LogisticaDespacho } from './logistica-despacho';
import { ReceptorDespacho } from './receptor-despacho';
import { SelectorDesplegable } from './selector-desplegable';
import { esSilencioso, pedirJSON } from './solicitud';

/** «Otro» de la lista de transportistas no es un nombre (`sinTransportista`): pide escribirlo y no se guarda solo. */
export const esOtroTransportista = (t: string | null | undefined) => !!t?.trim() && sinTransportista(t);
const OPCION_OTRO = '__otro__';

interface Props {
  actual: Cotizacion;
  admiteCambios: boolean;
  editable: boolean;
  ocupado: boolean;
  guardando: string | null;
  acciones: Pick<AccionesPanel, 'editar' | 'despacho' | 'flujo'>;
}

/**
 * Sección «Despacho» de la cotización: destino, dirección, transportista, entrega comprometida y, con la nota de
 * pedido generada, la fecha programada, la guía y el seguimiento (los mismos campos que en Despachos).
 */
export function DespachoCotizacion({ actual, admiteCambios, editable, ocupado, guardando, acciones }: Props) {
  /**
   * Transportistas de Ajustes, leídos del servidor cada vez que se abre Despacho (sin copia local: un cambio en
   * Ajustes se ve sin recargar). null: aún no se leen; 'error': no se pudieron leer.
   */
  const [transportistas, setTransportistas] = useState<string[] | null | 'error'>(null);
  const cargaTransportistas = useRef<AbortController | null>(null);
  /** Cotización en la que se eligió «Otro»: se pide el nombre y nada se guarda hasta escribirlo. */
  const [eligiendoOtro, setEligiendoOtro] = useState<string | null>(null);
  useEffect(() => () => cargaTransportistas.current?.abort(), []);
  function cargarTransportistas() {
    cargaTransportistas.current?.abort();
    const control = new AbortController();
    cargaTransportistas.current = control;
    pedirJSON<{ configuracion?: { transportistas?: string[] } }>('/api/configuracion-negocio', {
      signal: control.signal,
      cache: 'no-store',
    })
      .then((d) => setTransportistas(d.configuracion?.transportistas ?? []))
      .catch((e) => {
        if (!esSilencioso(e) && !control.signal.aborted) setTransportistas((t) => (Array.isArray(t) ? t : 'error'));
      });
  }
  // Desde la aprobación y hasta registrar el despacho, los datos logísticos se editan sin crear revisión.
  const editaDespacho = editable || (despachoEditable(actual) && !ocupado);
  const guardarDespacho = (cambios: Despacho, campo: string) =>
    editable ? acciones.editar({ despacho: cambios }, campo) : acciones.despacho(cambios, campo);
  // Transportista: la lista de Ajustes (sin «Otro», que se ofrece siempre al final) y, mientras se lee, el guardado.
  const transporte = actual.despacho?.transporte ?? '';
  const listaTransportistas = Array.isArray(transportistas) ? transportistas : null;
  const conocidos = (listaTransportistas ?? []).filter((t) => !esOtroTransportista(t));
  /** Escrito a mano: no está en la lista de Ajustes. «Otro» guardado literal (versiones anteriores) pide el nombre. */
  const transporteLibre = !!transporte && !esOtroTransportista(transporte) && !!listaTransportistas && !conocidos.includes(transporte);
  const valorTransportista =
    eligiendoOtro === actual.id || transporteLibre || esOtroTransportista(transporte) ? OPCION_OTRO : transporte;
  const opcionesTransportista = [
    { value: '', label: 'Seleccionar transportista' },
    ...conocidos.map((nombre) => ({ value: nombre, label: nombre })),
    ...(!listaTransportistas && transporte && !esOtroTransportista(transporte)
      ? [{ value: transporte, label: transporte }]
      : []),
    { value: OPCION_OTRO, label: transporteLibre ? `Otro · ${transporte}` : 'Otro' },
  ];
  // Fecha programada, guía y seguimiento: con la cotización aprobada y una nota vigente, también después de despachar.
  const logistica = actual.estado === 'aprobada' && actual.notas.some((n) => !n.anulada);
  return (
    <details
      id="despacho-details"
      key={`despacho-${actual.id}`}
      className="quote-details"
      onToggle={(e) => {
        if (e.currentTarget.open) cargarTransportistas();
      }}
    >
      <summary>
        <span>Despacho</span>
        <small>
          {[
            actual.despacho?.destino,
            esOtroTransportista(transporte) ? null : transporte,
            actual.flete ? `${pesos(actual.flete)} sin IVA` : null,
          ]
            .filter(Boolean)
            .join(' · ') || 'Destino, transporte y costo por confirmar'}
        </small>
      </summary>
      <div className="quote-dispatch-fields">
        <CampoEditable
          etiqueta="Destino"
          valor={actual.despacho?.destino ?? ''}
          vacio="Agregar comuna o destino"
          editable={editaDespacho}
          discreto
          guardando={guardando === 'despacho.destino'}
          maxLength={300}
          guardar={(v) => guardarDespacho({ destino: v || null }, 'despacho.destino')}
        />
        <CampoEditable
          etiqueta="Dirección de despacho"
          valor={actual.despacho?.direccion ?? ''}
          vacio="Agregar dirección"
          editable={editaDespacho}
          discreto
          guardando={guardando === 'despacho.direccion'}
          maxLength={300}
          guardar={(v) => guardarDespacho({ direccion: v || null }, 'despacho.direccion')}
        />
        {muestraReceptor(actual) && (
          <ReceptorDespacho
            despacho={actual.despacho}
            editable={editaDespacho}
            guardando={guardando}
            notaGenerada={actual.notas.some((n) => exigeReceptor(n.fabrica))}
            guardar={guardarDespacho}
          />
        )}
        <div className="ia-field item-select-field">
          <span>Transportista</span>
          <SelectorDesplegable
            ariaLabel="Transportista"
            value={valorTransportista}
            opciones={opcionesTransportista}
            onChange={(valor) => {
              // «Otro» no se guarda: primero se escribe el nombre.
              if (valor === OPCION_OTRO) return setEligiendoOtro(actual.id);
              setEligiendoOtro(null);
              void guardarDespacho({ transporte: valor || null }, 'despacho.transporte');
            }}
            disabled={!editaDespacho || ocupado}
          />
        </div>
        {transportistas === 'error' && (
          <p className="muted" role="status">
            No se pudo leer la lista de transportistas.{' '}
            <button type="button" className="enlace" onClick={cargarTransportistas}>
              Reintentar
            </button>
          </p>
        )}
        {valorTransportista === OPCION_OTRO && (
          <CampoEditable
            etiqueta="Nombre del transportista"
            valor={transporteLibre ? transporte : ''}
            vacio="Escribir el nombre del transportista"
            editable={editaDespacho}
            discreto
            abrirAlMontar={eligiendoOtro === actual.id && editaDespacho}
            alCancelar={() => {
              if (eligiendoOtro !== actual.id) return;
              setEligiendoOtro(null);
              requestAnimationFrame(() =>
                document
                  .querySelector<HTMLButtonElement>('#despacho-details [role="combobox"][aria-label="Transportista"]')
                  ?.focus(),
              );
            }}
            guardando={guardando === 'despacho.transporte'}
            maxLength={120}
            validar={(v) =>
              !v.trim() || esOtroTransportista(v) ? 'Escribe el nombre del transportista.' : null
            }
            guardar={async (v) => {
              const ok = await guardarDespacho({ transporte: v }, 'despacho.transporte');
              if (ok) setEligiendoOtro(null);
              return ok;
            }}
          />
        )}
        <p className="muted">
          Valor de despacho: {actual.flete ? `${pesos(actual.flete)} sin IVA` : 'sin flete'}. Se edita en
          la línea de flete del detalle del pedido.
        </p>
        <CampoEditable
          etiqueta="Entrega comprometida"
          valor={actual.despacho?.entregaComprometida ?? ''}
          vacio="Agregar fecha o compromiso"
          editable={editaDespacho}
          discreto
          guardando={guardando === 'despacho.entregaComprometida'}
          maxLength={120}
          guardar={(v) =>
            guardarDespacho({ entregaComprometida: v || null }, 'despacho.entregaComprometida')
          }
        />
        {logistica && (
          <LogisticaDespacho
            valores={{
              fechaProgramada: actual.despacho?.fechaProgramada ?? null,
              guia: actual.despacho?.guia ?? null,
              seguimiento: actual.despacho?.seguimiento ?? null,
            }}
            editable={actual.estadoOperativo !== 'completada'}
            ocupado={ocupado}
            guardar={(cambios) => acciones.flujo({ tipo: 'logistica_despacho', ...cambios })}
          />
        )}
        {/* `admiteCambios` y no `editable`: durante cada guardado `editable` se apaga y el bloque perdería su estado. */}
        {admiteCambios && esStarken(actual.despacho?.transporte) && (
          <CotizarStarken
            key={actual.id}
            actual={actual}
            aplicar={(cambios) => acciones.editar(cambios, 'despacho.valor')}
            ocupado={ocupado}
            guardando={guardando === 'despacho.valor'}
          />
        )}
      </div>
    </details>
  );
}
