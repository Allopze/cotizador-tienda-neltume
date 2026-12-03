import { digitoVerificador } from './cliente';
import type { Despacho, Fabrica, NotaPedido } from './estado';

// Datos de quien recibe el despacho: nombre completo, RUT y celular. Los exige solo la nota de pedido de la fábrica
// de Panguipulli; las demás notas no los piden, no los guardan y no los imprimen.

/** Las notas de pedido que llevan «Datos de quien recibe». */
export const exigeReceptor = (fabrica: Fabrica | null | undefined) => fabrica === 'panguipulli';

/** Los tres campos del despacho, en el orden en que se piden y se imprimen. */
export const CAMPOS_RECEPTOR = ['recibeNombre', 'recibeRut', 'recibeTelefono'] as const;
export type CampoReceptor = (typeof CAMPOS_RECEPTOR)[number];
export const etiquetaReceptor: Record<CampoReceptor, string> = {
  recibeNombre: 'Nombre',
  recibeRut: 'RUT',
  recibeTelefono: 'Teléfono',
};
export const NO_INFORMADO = 'No informado';

/** Nombre sin espacios sobrantes; null si queda vacío. */
export function normalizarNombreReceptor(texto: string | null | undefined): string | null {
  const limpio = (texto ?? '').replace(/\s+/g, ' ').trim();
  return limpio || null;
}

/** RUT normalizado para guardar: «12345678-5» (sin puntos, con guion, DV en mayúscula); null si el DV no cuadra. */
export function normalizarRutReceptor(texto: string | null | undefined): string | null {
  const compacto = (texto ?? '').replace(/[.\s‐-]/g, '').toUpperCase();
  const m = compacto.match(/^0*(\d{7,8})([\dK])$/);
  if (!m || digitoVerificador(m[1]) !== m[2]) return null;
  return `${m[1]}-${m[2]}`;
}

/** «12345678-5» → «12.345.678-5». Un texto que no es un RUT normalizado se devuelve igual. */
export function formatearRutReceptor(rut: string): string {
  const m = rut.match(/^(\d{7,8})-([\dK])$/);
  return m ? `${m[1].replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${m[2]}` : rut;
}

/**
 * Celular chileno normalizado para guardar: «+56912345678». Acepta «+56 9 1234 5678», «56912345678», «912345678» o
 * «9 1234 5678», con guiones, paréntesis o espacios; null si no es un celular (9 seguido de 8 dígitos).
 */
export function normalizarCelular(texto: string | null | undefined): string | null {
  const digitos = (texto ?? '').replace(/[\s().-]/g, '');
  const m = digitos.match(/^(?:\+?56)?(9\d{8})$/);
  return m ? `+56${m[1]}` : null;
}

/** «+56912345678» → «+56 9 1234 5678». Un texto que no es un celular normalizado se devuelve igual. */
export function formatearCelular(telefono: string): string {
  const m = telefono.match(/^\+56(9)(\d{4})(\d{4})$/);
  return m ? `+56 ${m[1]} ${m[2]} ${m[3]}` : telefono;
}

/** Mensaje si `valor` no sirve para `campo`; null si sirve o si está vacío. Nunca repite el valor. */
export function errorCampoReceptor(campo: CampoReceptor, valor: string | null | undefined): string | null {
  if (!valor?.trim()) return null;
  if (campo === 'recibeRut' && !normalizarRutReceptor(valor))
    return 'El RUT de quien recibe no es válido: revisa el dígito verificador.';
  if (campo === 'recibeTelefono' && !normalizarCelular(valor))
    return 'El teléfono de quien recibe debe ser un celular chileno: +56 9 y 8 dígitos.';
  return null;
}

/** `valor` normalizado para `campo` (ya validado con `errorCampoReceptor`); null si está vacío. */
export function normalizarCampoReceptor(campo: CampoReceptor, valor: string | null | undefined): string | null {
  if (campo === 'recibeNombre') return normalizarNombreReceptor(valor);
  if (!valor?.trim()) return null;
  return campo === 'recibeRut' ? normalizarRutReceptor(valor) : normalizarCelular(valor);
}

/** Los tres datos de quien recibe están completos y bien formados. */
export const receptorCompleto = (d: Pick<Despacho, CampoReceptor> | null | undefined) =>
  !!normalizarNombreReceptor(d?.recibeNombre) && !!normalizarRutReceptor(d?.recibeRut) && !!normalizarCelular(d?.recibeTelefono);

/** Lo que falta, en palabras: «nombre, RUT y teléfono». Vacío si no falta nada. */
export function faltantesReceptor(d: Pick<Despacho, CampoReceptor> | null | undefined): string {
  const faltan = [
    !normalizarNombreReceptor(d?.recibeNombre) && 'nombre',
    !normalizarRutReceptor(d?.recibeRut) && 'RUT',
    !normalizarCelular(d?.recibeTelefono) && 'teléfono',
  ].filter((f): f is string => !!f);
  return faltan.length > 1 ? `${faltan.slice(0, -1).join(', ')} y ${faltan.at(-1)}` : (faltan[0] ?? '');
}

/** Solo los datos de quien recibe que tiene el despacho, para copiarlos sin cambiar la forma de los demás. */
export const receptorDe = (d: Pick<Despacho, CampoReceptor> | null | undefined): Partial<Pick<Despacho, CampoReceptor>> =>
  Object.fromEntries(CAMPOS_RECEPTOR.filter((c) => d?.[c]).map((c) => [c, d![c]]));

/** Filas «Nombre / RUT / Teléfono» para imprimir o mostrar; «No informado» en lo que falta (notas antiguas). */
export function filasReceptor(d: Pick<Despacho, CampoReceptor> | null | undefined): [string, string][] {
  return [
    [etiquetaReceptor.recibeNombre, d?.recibeNombre || NO_INFORMADO],
    [etiquetaReceptor.recibeRut, d?.recibeRut ? formatearRutReceptor(d.recibeRut) : NO_INFORMADO],
    [etiquetaReceptor.recibeTelefono, d?.recibeTelefono ? formatearCelular(d.recibeTelefono) : NO_INFORMADO],
  ];
}

/**
 * La sección «Datos de quien recibe» de la cotización se muestra si alguna nota es de Panguipulli o, antes de
 * generarlas, si algún ítem ya está asignado a Panguipulli.
 */
export function muestraReceptor(q: {
  notas: Pick<NotaPedido, 'fabrica'>[];
  solicitudes: { fabrica?: Fabrica | null }[];
}) {
  if (q.notas.length) return q.notas.some((n) => exigeReceptor(n.fabrica));
  return q.solicitudes.some((s) => exigeReceptor(s.fabrica));
}
