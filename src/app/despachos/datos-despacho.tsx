'use client';
import { useId, useState, type FormEvent } from 'react';
import type { DespachoFila } from '@/negocio/despachos';
import { sinTransportista } from '@/negocio/estado';

const CAMPOS = [
  ['direccion', 'Dirección', 300],
  ['destino', 'Destino', 300],
  ['transporte', 'Transportista', 120],
  ['entregaComprometida', 'Entrega comprometida', 120],
] as const;
type Campo = (typeof CAMPOS)[number][0];
type Datos = Record<Campo, string>;

const desde = (d: DespachoFila): Datos => ({
  direccion: d.direccion ?? '',
  destino: d.destino ?? '',
  transporte: sinTransportista(d.transporte) ? '' : (d.transporte ?? ''),
  entregaComprometida: d.entregaComprometida ?? '',
});

interface Props {
  despacho: DespachoFila;
  /** Mientras no salga el despacho (`despachoEditable`). */
  editable: boolean;
  ocupado: boolean;
  transportistas: string[];
  ejecutar: (accion: Record<string, unknown>) => Promise<boolean>;
}

/** Dirección, destino, transportista y entrega comprometida (acción `despacho`): solo se envía lo que cambió. */
export function DatosDespacho(props: Props) {
  const clave = JSON.stringify(desde(props.despacho));
  return <Formulario key={clave} {...props} />;
}

function Formulario({ despacho, editable, ocupado, transportistas, ejecutar }: Props) {
  const id = useId();
  const guardado = desde(despacho);
  const [datos, setDatos] = useState<Datos>(guardado);
  const [mensaje, setMensaje] = useState('');
  if (!editable)
    return (
      <>
        <p className="desp-ayuda">El despacho ya salió: la dirección, el destino y el transportista no se cambian.</p>
        <dl className="desp-logistica-leida">
          {CAMPOS.filter(([c]) => guardado[c]).map(([c, etiqueta]) => (
            <div key={c}>
              <dt>{etiqueta}</dt>
              <dd>{guardado[c]}</dd>
            </div>
          ))}
        </dl>
      </>
    );
  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (ocupado) return;
    const cambios = Object.fromEntries(
      CAMPOS.filter(([c]) => datos[c].trim() !== guardado[c]).map(([c]) => [c, datos[c].trim() || null]),
    );
    if (!Object.keys(cambios).length) return setMensaje('No hay cambios que guardar.');
    setMensaje('');
    await ejecutar({ tipo: 'despacho', despacho: cambios });
  }
  return (
    <form className="desp-datos" onSubmit={(e) => void enviar(e)}>
      {CAMPOS.map(([c, etiqueta, largo]) => (
        <label key={c} className={`ia-field${c === 'direccion' ? ' desp-campo-ancho' : ''}`}>
          <span>{etiqueta}</span>
          <input
            value={datos[c]}
            maxLength={largo}
            autoComplete="off"
            list={c === 'transporte' ? `${id}-transportistas` : undefined}
            onChange={(e) => {
              setMensaje('');
              setDatos((d) => ({ ...d, [c]: e.target.value }));
            }}
            disabled={ocupado}
          />
        </label>
      ))}
      <datalist id={`${id}-transportistas`}>
        {transportistas.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <div className="desp-form-acciones">
        <button type="submit" className="button secondary small" disabled={ocupado}>
          Guardar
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
