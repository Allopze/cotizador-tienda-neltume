'use client';
import {
  CAMPOS_RECEPTOR,
  errorCampoReceptor,
  formatearCelular,
  formatearRutReceptor,
  type CampoReceptor,
} from '@/negocio/receptor';
import { CampoEditable } from './campo-editable';
import type { Despacho } from './contrato';

const CAMPOS: Record<CampoReceptor, { etiqueta: string; vacio: string; largo: number; mostrar: (v: string) => string }> = {
  recibeNombre: { etiqueta: 'Nombre completo', vacio: 'Agregar nombre', largo: 120, mostrar: (v) => v },
  recibeRut: { etiqueta: 'RUT', vacio: 'Agregar RUT', largo: 20, mostrar: formatearRutReceptor },
  recibeTelefono: { etiqueta: 'Teléfono', vacio: 'Agregar celular', largo: 30, mostrar: formatearCelular },
};

interface Props {
  despacho: Despacho | null | undefined;
  editable: boolean;
  guardando: string | null;
  /** Ya hay una nota de Panguipulli: los cambios quedan en la cotización, no en esa nota. */
  notaGenerada: boolean;
  guardar: (cambios: Despacho, campo: string) => Promise<boolean>;
}

/**
 * «Datos de quien recibe» en Despacho: solo para la nota de pedido de Panguipulli, que no se genera sin ellos. El
 * servidor valida el RUT y el celular y los guarda normalizados; aquí se valida antes de enviar.
 */
export function ReceptorDespacho({ despacho, editable, guardando, notaGenerada, guardar }: Props) {
  return (
    <div className="receptor-despacho" role="group" aria-labelledby="receptor-despacho-titulo">
      <p className="receptor-despacho-titulo" id="receptor-despacho-titulo">
        Datos de quien recibe
      </p>
      <p className="muted">
        {notaGenerada
          ? 'La nota de pedido de Panguipulli ya generada conserva los datos con que se generó.'
          : 'Obligatorios para generar la nota de pedido de Panguipulli.'}
      </p>
      {CAMPOS_RECEPTOR.map((campo) => {
        const { etiqueta, vacio, largo, mostrar } = CAMPOS[campo];
        const valor = despacho?.[campo] ?? '';
        return (
          <CampoEditable
            key={campo}
            etiqueta={etiqueta}
            valor={valor}
            mostrar={valor ? mostrar(valor) : undefined}
            vacio={vacio}
            editable={editable}
            discreto
            guardando={guardando === `despacho.${campo}`}
            maxLength={largo}
            validar={(v) => errorCampoReceptor(campo, v)}
            guardar={(v) => guardar({ [campo]: v || null }, `despacho.${campo}`)}
          />
        );
      })}
    </div>
  );
}
