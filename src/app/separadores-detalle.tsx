'use client';
import { useId, useRef, useState, type FormEvent } from 'react';
import { CampoEditable } from './campo-editable';
import {
  LARGO_TITULO_SEPARADOR,
  MAX_SEPARADORES,
  NOMBRE_SEPARADOR,
  TIPOS_SEPARADOR,
  type Separador,
  type TipoSeparador,
} from '@/negocio/separadores';

// Separadores del detalle: espacios en blanco, títulos y líneas entre los productos (ver negocio/separadores.ts). Solo
// ordenan la cotización del cliente: no tienen cantidad ni precio, y la nota de pedido no los imprime.

/** Nombre del separador para lectores de pantalla y botones: «Título Baños», «Línea». */
export const nombreSeparador = (s: Separador) => (s.tipo === 'titulo' && s.texto ? `título «${s.texto}»` : NOMBRE_SEPARADOR[s.tipo].toLowerCase());

const errorTitulo = (v: string) => (v.trim() ? null : 'Escribe el texto del título.');

/** Fila de un separador en el detalle. Editable: el título se corrige en el lugar y la fila sube, baja o se quita. */
export function FilaSeparador({
  separador,
  editable,
  conAcciones,
  guardando,
  primera,
  ultima,
  guardarTexto,
  mover,
  quitar,
}: {
  separador: Separador;
  editable: boolean;
  /** La tabla tiene la columna de acciones (cotización editable). */
  conAcciones: boolean;
  guardando: boolean;
  primera: boolean;
  ultima: boolean;
  guardarTexto: (texto: string) => Promise<boolean>;
  mover: (hacia: 'arriba' | 'abajo') => void;
  quitar: () => void;
}) {
  const nombre = nombreSeparador(separador);
  return (
    <tr className={`fila-separador fila-separador-${separador.tipo}`}>
      <td colSpan={4}>
        {separador.tipo === 'titulo' ? (
          conAcciones ? (
            <CampoEditable
              etiqueta="Título"
              etiquetaOculta
              discreto
              className="separador-titulo"
              valor={separador.texto ?? ''}
              mostrar={separador.texto}
              editable={editable}
              guardando={guardando}
              maxLength={LARGO_TITULO_SEPARADOR}
              cursorAlFinal
              validar={errorTitulo}
              guardar={guardarTexto}
            />
          ) : (
            <span className="separador-titulo">{separador.texto}</span>
          )
        ) : (
          <span className="separador-marca">
            {separador.tipo === 'linea' && <span className="separador-raya" aria-hidden="true" />}
            {conAcciones && <small>{NOMBRE_SEPARADOR[separador.tipo]}</small>}
            {!conAcciones && <span className="sr-only">{NOMBRE_SEPARADOR[separador.tipo]}</span>}
          </span>
        )}
      </td>
      {conAcciones && (
        <td className="celda-acciones">
          <div className="item-acciones">
            <button
              type="button"
              className="move-item"
              onClick={() => mover('arriba')}
              disabled={!editable || primera}
              aria-label={`Mover ${nombre} hacia arriba`}
              title="Mover hacia arriba"
            >
              ↑
            </button>
            <button
              type="button"
              className="move-item"
              onClick={() => mover('abajo')}
              disabled={!editable || ultima}
              aria-label={`Mover ${nombre} hacia abajo`}
              title="Mover hacia abajo"
            >
              ↓
            </button>
            {/* Los huecos de «Separador debajo» y «Duplicar»: la × queda bajo la de los productos. */}
            <span className="move-item separador-hueco" aria-hidden="true" />
            <span className="move-item separador-hueco" aria-hidden="true" />
            <button type="button" className="remove" onClick={quitar} disabled={!editable} aria-label={`Quitar ${nombre}`}>
              ×
            </button>
          </div>
        </td>
      )}
    </tr>
  );
}

const AYUDA_TIPO: Record<TipoSeparador, string> = {
  titulo: 'Un encabezado para un grupo de productos, por ejemplo «Puertas interiores».',
  espacio: 'Una separación en blanco entre dos grupos.',
  linea: 'Una línea que divide el detalle.',
};

/**
 * Formulario de un separador nuevo: qué poner (título, espacio o línea) y dónde, antes del primer producto o después de
 * cualquiera. `alInicio`: va pegado al producto de arriba, antes de los separadores que ya hay en ese lugar («Separador
 * debajo» de un producto); si no, después de ellos.
 */
function FormSeparador({
  productos,
  separadores,
  disabled,
  guardar,
  posicionInicial,
  alInicio = false,
  enfocar = false,
  className,
  alTerminar,
}: {
  productos: string[];
  separadores: Separador[];
  disabled: boolean;
  guardar: (separadores: Separador[]) => Promise<boolean>;
  posicionInicial?: number;
  alInicio?: boolean;
  enfocar?: boolean;
  className: string;
  /** Al agregar o cancelar: quien lo muestra lo cierra. */
  alTerminar: () => void;
}) {
  const id = useId();
  const [tipo, setTipo] = useState<TipoSeparador>('titulo');
  const [texto, setTexto] = useState('');
  const [posicion, setPosicion] = useState<number | null>(posicionInicial ?? null);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const donde = Math.min(posicion ?? productos.length, productos.length);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (tipo === 'titulo' && !texto.trim()) {
      setError('Escribe el texto del título.');
      return;
    }
    setEnviando(true);
    const nuevo: Separador = { id: crypto.randomUUID(), tipo, posicion: donde, texto: tipo === 'titulo' ? texto.trim() : null };
    const ok = await guardar(alInicio ? [nuevo, ...separadores] : [...separadores, nuevo]);
    setEnviando(false);
    if (!ok) return;
    setTexto('');
    setError('');
    setPosicion(posicionInicial ?? null);
    alTerminar();
  }

  return (
    <form className={className} onSubmit={enviar} onKeyDown={(e) => e.key === 'Escape' && alTerminar()}>
      <fieldset>
        <legend>Qué poner entre los productos</legend>
        {TIPOS_SEPARADOR.map((t) => (
          <label key={t} className="separador-opcion">
            <input type="radio" name={`${id}-tipo`} value={t} checked={tipo === t} onChange={() => setTipo(t)} />
            <span>
              <strong>{NOMBRE_SEPARADOR[t]}</strong>
              <small>{AYUDA_TIPO[t]}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {tipo === 'titulo' && (
        <label className="separador-campo">
          <span>Texto del título</span>
          <input
            value={texto}
            maxLength={LARGO_TITULO_SEPARADOR}
            autoFocus={enfocar}
            onChange={(e) => {
              setTexto(e.target.value);
              if (error) setError('');
            }}
            aria-invalid={!!error || undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            placeholder="Ej.: Puertas interiores"
          />
        </label>
      )}
      <label className="separador-campo">
        <span>Dónde</span>
        <select value={donde} onChange={(e) => setPosicion(Number(e.target.value))}>
          <option value={0}>Antes del primer producto</option>
          {productos.map((nombre, i) => (
            <option key={i} value={i + 1}>
              {i + 1 === productos.length ? `Al final, después de ${i + 1}. ${nombre}` : `Después de ${i + 1}. ${nombre}`}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p className="separador-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
      <div className="separador-agregar-botones">
        <button type="submit" className="button primary small" disabled={enviando || disabled}>
          {enviando ? 'Agregando…' : 'Agregar'}
        </button>
        <button type="button" className="button secondary small" onClick={alTerminar}>
          Cancelar
        </button>
      </div>
      <p className="separador-nota">Solo ordena la cotización del cliente: no cambia cantidades ni precios.</p>
    </form>
  );
}

/** «+ Separador» de la cabecera de Productos: el formulario en un panel desplegable; por omisión, al final. */
export function AgregarSeparador({
  productos,
  separadores,
  disabled,
  guardar,
}: {
  /** Nombre de cada producto, en el orden del detalle. */
  productos: string[];
  separadores: Separador[];
  disabled: boolean;
  guardar: (separadores: Separador[]) => Promise<boolean>;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const lleno = separadores.length >= MAX_SEPARADORES;
  return (
    <details className="separador-agregar" ref={menu}>
      <summary className="button secondary small" aria-disabled={disabled || lleno || undefined} onClick={(e) => (disabled || lleno) && e.preventDefault()}>
        + Separador
      </summary>
      <FormSeparador
        className="separador-agregar-panel"
        productos={productos}
        separadores={separadores}
        disabled={disabled}
        guardar={guardar}
        alTerminar={() => {
          if (menu.current) menu.current.open = false;
        }}
      />
    </details>
  );
}

/**
 * «Separador debajo» de un producto: el formulario en una fila bajo ese producto, con el lugar ya elegido (justo
 * debajo de él, antes de los separadores que ya estaban ahí). Se puede cambiar el lugar igual.
 */
export function FilaNuevoSeparador({
  indice,
  productos,
  separadores,
  disabled,
  guardar,
  columnas,
  cerrar,
}: {
  /** Índice del producto bajo el que se abrió. */
  indice: number;
  productos: string[];
  separadores: Separador[];
  disabled: boolean;
  guardar: (separadores: Separador[]) => Promise<boolean>;
  columnas: number;
  cerrar: () => void;
}) {
  return (
    <tr className="fila-separador-nuevo">
      <td colSpan={columnas}>
        <FormSeparador
          className="separador-agregar-panel separador-en-fila"
          productos={productos}
          separadores={separadores}
          disabled={disabled}
          guardar={guardar}
          posicionInicial={indice + 1}
          alInicio
          enfocar
          alTerminar={cerrar}
        />
      </td>
    </tr>
  );
}
