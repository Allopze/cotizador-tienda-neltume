// Validación de la línea de flete del panel (cantidad × unitario sin IVA). Los límites son los de `fleteLinea` en
// src/servidor/esquema-accion.ts. La app de Android repite estas reglas (reglas/Estado.kt) y
// tests/vectores-movil.test.ts las compara.
import { leerPesos } from './cifras';

/** Error de la cantidad escrita del flete (entero entre 1 y 10.000), o null si sirve. */
export function errorCantidadFlete(v: string): string | null {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 10000 ? null : 'La cantidad debe ser un número entero entre 1 y 10.000.';
}

/** Error del unitario escrito del flete (vacío es $0; entero entre $0 y $100.000.000), o null si sirve. */
export function errorUnitarioFlete(v: string): string | null {
  const n = v ? leerPesos(v) : 0;
  return Number.isSafeInteger(n) && n >= 0 && n <= 100_000_000
    ? null
    : 'El flete debe ser un monto entero en pesos, entre $0 y $100.000.000.';
}
