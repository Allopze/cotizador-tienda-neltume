'use client';
import { useId, useState, type FormEvent } from 'react';
import { diaMesAnio } from '@/negocio/despachos';
import { fechaLocal } from '@/negocio/vigencia';
import './despachos/gestion.css';

/** Fecha programada, guía y seguimiento del despacho de un pedido (acción `logistica_despacho`). */
export interface Logistica {
  fechaProgramada: string | null;
  guia: string | null;
  seguimiento: string | null;
}
/** Solo los campos que cambian; null borra. */
export type CambiosLogistica = Partial<Logistica>;

const CAMPOS = ['fechaProgramada', 'guia', 'seguimiento'] as const;
const limpio = (texto: string) => texto.trim() || null;

/** Lo que cambió entre lo guardado y lo escrito (vacío → null). */
export function cambiosLogistica(guardado: Logistica, escrito: Logistica): CambiosLogistica {
  const cambios: CambiosLogistica = {};
  for (const campo of CAMPOS) {
    const nuevo = limpio(escrito[campo] ?? '');
    if (nuevo !== (guardado[campo] ?? null)) cambios[campo] = nuevo;
  }
  return cambios;
}

/** Tope de la fecha programada: un año desde hoy (el servidor lo vuelve a exigir). */
function unAnio() {
  const [a, m, d] = fechaLocal(new Date()).split('-');
  return `${Number(a) + 1}-${m}-${d}`;
}

interface Props {
  valores: Logistica;
  /** Falso con el pedido completado: se muestra lo anotado, sin formulario. */
  editable: boolean;
  ocupado: boolean;
  /** Envía solo lo que cambió; responde si se guardó. */
  guardar: (cambios: CambiosLogistica) => Promise<boolean>;
}

/**
 * Fecha programada de salida, N° de guía y N° de seguimiento: los mismos campos en el panel de Despachos y en la
 * sección Despacho de la cotización. Se editan también después de despachar, hasta completar el pedido.
 */
export function LogisticaDespacho(props: Props) {
  // El aviso vive aquí: al guardar, el borrador se vuelve a montar con lo guardado (key) y lo perdería.
  const [mensaje, setMensaje] = useState<string | null>(null);
  const clave = CAMPOS.map((c) => props.valores[c] ?? '').join('|');
  return <FormularioLogistica key={clave} {...props} mensaje={mensaje} setMensaje={setMensaje} />;
}

function FormularioLogistica({
  valores,
  editable,
  ocupado,
  guardar,
  mensaje,
  setMensaje,
}: Props & { mensaje: string | null; setMensaje: (m: string | null) => void }) {
  const id = useId();
  const [escrito, setEscrito] = useState<Logistica>(valores);
  if (!editable) {
    const filas: [string, string | null][] = [
      ['Fecha programada', valores.fechaProgramada ? diaMesAnio(valores.fechaProgramada) : null],
      ['N° de guía', valores.guia],
      ['N° de seguimiento', valores.seguimiento],
    ];
    if (!filas.some(([, v]) => v)) return null;
    return (
      <dl className="desp-logistica-leida">
        {filas
          .filter(([, v]) => v)
          .map(([etiqueta, valor]) => (
            <div key={etiqueta}>
              <dt>{etiqueta}</dt>
              <dd>{valor}</dd>
            </div>
          ))}
      </dl>
    );
  }
  const cambiar = (campo: keyof Logistica, valor: string) => {
    setMensaje(null);
    setEscrito((e) => ({ ...e, [campo]: valor }));
  };
  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (ocupado) return;
    const cambios = cambiosLogistica(valores, escrito);
    if (!Object.keys(cambios).length) return setMensaje('No hay cambios que guardar.');
    setMensaje(null);
    if (await guardar(cambios)) setMensaje('Logística guardada.');
  }
  return (
    <form className="desp-logistica" onSubmit={(e) => void enviar(e)} aria-describedby={`${id}-ayuda`}>
      <label className="ia-field">
        <span>Fecha programada</span>
        <input
          type="date"
          value={escrito.fechaProgramada ?? ''}
          max={unAnio()}
          onChange={(e) => cambiar('fechaProgramada', e.target.value)}
          disabled={ocupado}
        />
      </label>
      <label className="ia-field">
        <span>N° de guía</span>
        <input
          value={escrito.guia ?? ''}
          maxLength={30}
          autoComplete="off"
          onChange={(e) => cambiar('guia', e.target.value)}
          disabled={ocupado}
        />
      </label>
      <label className="ia-field">
        <span>N° de seguimiento</span>
        <input
          value={escrito.seguimiento ?? ''}
          maxLength={60}
          autoComplete="off"
          onChange={(e) => cambiar('seguimiento', e.target.value)}
          disabled={ocupado}
        />
      </label>
      <p id={`${id}-ayuda`} className="desp-ayuda">
        La guía y el seguimiento se pueden anotar también después de despachar.
      </p>
      <div className="desp-form-acciones">
        <button type="submit" className="button secondary small" disabled={ocupado}>
          Guardar logística
        </button>
        {mensaje && (
          <span className="desp-guardado" role="status">
            {mensaje}
          </span>
        )}
      </div>
    </form>
  );
}
