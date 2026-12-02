// Numeración elegida a mano: al emitir (cuenta administradora) y al cambiar el número de un documento ya emitido.
// La app de Android repite estas reglas (android/nucleo/.../reglas/Numeracion.kt); tests/vectores-movil.test.ts las
// compara.
import type { Fabrica } from './estado';

/** Último número de cotización usado o reservado y el rango de un número elegido a mano (`GET ?numeracion=1`). */
export interface Numeracion {
  ultimo: number;
  siguiente: number;
  tope: number;
}

/** Numeración de la cotización y de las notas de cada fábrica (`GET ?numeracion=1`). */
export interface NumeracionDocumentos extends Numeracion {
  notas?: Partial<Record<Fabrica, Numeracion>>;
}

const miles = (x: number) => x.toLocaleString('es-CL');

/** «1.250» se lee como 1250: los puntos de miles y los espacios no hacen inválido el número. */
export const numeroEscrito = (texto: string) => texto.replace(/[.\s]/g, '');

/**
 * Error del número escrito en el diálogo de emisión, o null si sirve. Sin la numeración (no llegó), solo se
 * revisa que sea un entero positivo: el servidor vuelve a validar el rango al emitir.
 */
export function errorNumeroManual(escrito: string, numeracion: Numeracion | null): string | null {
  if (!escrito) return null;
  if (!/^\d+$/.test(escrito) || Number(escrito) <= 0) return 'El número debe ser un entero positivo.';
  if (!numeracion) return null;
  const n = Number(escrito);
  if (n <= numeracion.ultimo)
    return `El N° ${miles(n)} ya se usó o quedó reservado: elige uno desde el ${miles(numeracion.siguiente)}.`;
  if (n > numeracion.tope)
    return `El número puede saltar hasta 1.000 sobre el último: elige uno entre el ${miles(numeracion.siguiente)} y el ${miles(numeracion.tope)}.`;
  return null;
}

/** La serie del documento: la de cotizaciones o, para una nota con fábrica, la de esa fábrica. Null si no llegó. */
export function serieDe(
  numeracion: NumeracionDocumentos | null,
  documento: 'cotizacion' | 'nota',
  fabrica?: Fabrica | null,
): Numeracion | null {
  if (!numeracion) return null;
  if (documento === 'nota' && fabrica) return numeracion.notas?.[fabrica] ?? null;
  return { ultimo: numeracion.ultimo, siguiente: numeracion.siguiente, tope: numeracion.tope };
}

/**
 * Error del número nuevo de un documento ya emitido, o null si sirve. Uno menor que el último solo sirve si nunca
 * se usó: eso lo comprueba el servidor.
 */
export function errorNumeroNuevo(numero: string, actual: number, serie: Numeracion | null): string | null {
  const escrito = numeroEscrito(numero);
  if (!escrito) return 'Escribe el número nuevo.';
  if (!/^\d+$/.test(escrito) || Number(escrito) <= 0) return 'El número debe ser un entero positivo.';
  if (Number(escrito) === actual) return `El documento ya tiene el N° ${miles(actual)}.`;
  if (serie && Number(escrito) > serie.tope)
    return `El número puede saltar hasta 1.000 sobre el último: elige uno hasta el ${miles(serie.tope)}.`;
  return null;
}
