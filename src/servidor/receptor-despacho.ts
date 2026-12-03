import type { Despacho, Fabrica } from '../negocio/estado';
import {
  CAMPOS_RECEPTOR,
  errorCampoReceptor,
  exigeReceptor,
  faltantesReceptor,
  normalizarCampoReceptor,
  type CampoReceptor,
} from '../negocio/receptor';
import { ErrorUsuario } from './errores';

// Validación en el servidor de «Datos de quien recibe». Ni los mensajes de error ni la actividad repiten el RUT o el
// teléfono: la actividad queda en la base y los errores pueden terminar en un registro.

const ETIQUETA_ACTIVIDAD: Record<CampoReceptor, string> = {
  recibeNombre: 'nombre',
  recibeRut: 'RUT',
  recibeTelefono: 'teléfono',
};

/**
 * Aplica sobre `despacho` los cambios de quien recibe, validados y normalizados. Lanza 400 si el RUT o el celular no
 * son válidos. Devuelve el texto de lo que cambió para la actividad, sin los valores.
 */
export function aplicarReceptor(despacho: Despacho, cambios: Partial<Despacho>): string | null {
  const cambiados: string[] = [];
  for (const campo of CAMPOS_RECEPTOR) {
    if (cambios[campo] === undefined) continue;
    const error = errorCampoReceptor(campo, cambios[campo]);
    if (error) throw new ErrorUsuario(error, campo === 'recibeRut' ? 'rut_invalido' : 'telefono_invalido');
    const nuevo = normalizarCampoReceptor(campo, cambios[campo]);
    if (nuevo === (despacho[campo] ?? null)) continue;
    if (nuevo) despacho[campo] = nuevo;
    else delete despacho[campo];
    cambiados.push(ETIQUETA_ACTIVIDAD[campo]);
  }
  return cambiados.length ? `Quien recibe: ${cambiados.join(', ')} actualizado` : null;
}

/** Rechaza generar notas si alguna va a Panguipulli y faltan datos de quien recibe. */
export function exigirReceptorParaNotas(fabricas: Fabrica[], despacho: Despacho | null | undefined) {
  if (!fabricas.some(exigeReceptor)) return;
  const faltan = faltantesReceptor(despacho);
  if (faltan)
    throw new ErrorUsuario(
      `Para generar la nota de pedido de Panguipulli completa en Despacho los datos de quien recibe: falta ${faltan}.`,
      'receptor_incompleto',
    );
}
