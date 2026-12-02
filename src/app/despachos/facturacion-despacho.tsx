'use client';
import { useState } from 'react';
import { textoFacturada, type FilaDespacho } from '@/negocio/despachos';
import type { Cotizacion } from '@/negocio/estado';
import { mismosReceptores, receptorDesdeCliente, type TipoDocumentoTributario } from '@/negocio/facturacion';
import {
  editableAReceptor,
  receptorAEditable,
  ReceptorFacturacionCampos,
  ResumenReceptor,
  validarReceptorEditable,
  type ReceptorEditable,
} from '../receptor-facturacion';

type Opcion = 'sin_definir' | TipoDocumentoTributario;
const OPCIONES = [
  ['sin_definir', 'Aún no sabe'],
  ['boleta', 'Boleta'],
  ['factura', 'Factura'],
] as const;

interface Props {
  fila: FilaDespacho;
  /** Para precargar el receptor con los datos del cliente; null mientras se lee. */
  cotizacion: Cotizacion | null;
  ocupado: boolean;
  ejecutar: (accion: Record<string, unknown>) => Promise<boolean>;
}

/**
 * Documento (boleta o factura) y receptor mientras la facturación está pendiente (acción `datos_facturacion`), con
 * los mismos campos que el seguimiento de la cotización. Ya facturada, solo se muestra.
 */
export function FacturacionDespacho(props: Props) {
  const f = props.fila.facturacion;
  const clave = `${f.estado}:${f.documento}:${JSON.stringify(f.receptor)}:${props.cotizacion ? 1 : 0}`;
  return <Cuerpo key={clave} {...props} />;
}

function Cuerpo({ fila, cotizacion, ocupado, ejecutar }: Props) {
  const f = fila.facturacion;
  const [documento, setDocumento] = useState<Opcion>(f.documento ?? 'sin_definir');
  const [receptor, setReceptor] = useState<ReceptorEditable>(() =>
    receptorAEditable(f.receptor ?? (cotizacion ? receptorDesdeCliente(cotizacion.cliente) : null)),
  );
  const [errores, setErrores] = useState<{ rut?: string | null; correo?: string | null }>({});
  if (f.estado === 'facturada')
    return (
      <>
        <p className="desp-ayuda">La facturación ya se registró: sus datos no se cambian.</p>
        <p>{textoFacturada(f)}</p>
        {f.receptor && <ResumenReceptor receptor={f.receptor} />}
      </>
    );
  const normalizado = documento === 'sin_definir' ? null : documento;
  const borrador = editableAReceptor(receptor);
  const hayCambios =
    f.documento !== normalizado || (normalizado === 'factura' && !mismosReceptores(f.receptor, borrador));
  async function guardar() {
    if (ocupado || !hayCambios) return;
    if (normalizado === 'factura') {
      const v = validarReceptorEditable(receptor);
      if (v.errorRut || v.errorCorreo) return setErrores({ rut: v.errorRut, correo: v.errorCorreo });
    }
    setErrores({});
    await ejecutar({
      tipo: 'datos_facturacion',
      documento: normalizado,
      receptor: normalizado === 'factura' ? borrador : null,
    });
  }
  return (
    <div className="desp-facturacion">
      <fieldset className="facturacion-opciones-fila" aria-label="Documento pedido por el cliente">
        {OPCIONES.map(([valor, etiqueta]) => (
          <label key={valor} className="facturacion-pill">
            <input
              type="radio"
              name={`despacho-doc-${fila.id}`}
              value={valor}
              checked={documento === valor}
              disabled={ocupado}
              onChange={() => {
                setDocumento(valor);
                setErrores({});
              }}
            />
            <span>{etiqueta}</span>
          </label>
        ))}
      </fieldset>
      {documento === 'factura' && (
        <ReceptorFacturacionCampos
          valor={receptor}
          alCambiar={(r) => {
            setReceptor(r);
            if (errores.rut || errores.correo) {
              const v = validarReceptorEditable(r);
              setErrores({ rut: v.errorRut, correo: v.errorCorreo });
            }
          }}
          disabled={ocupado}
          prefijoId="despachos"
          errores={errores}
        />
      )}
      {hayCambios && (
        <div className="desp-form-acciones">
          <button type="button" className="button primary small" disabled={ocupado} onClick={() => void guardar()}>
            Guardar datos de facturación
          </button>
          <span className="campo-sin-guardar">Cambios sin guardar</span>
        </div>
      )}
    </div>
  );
}
