// Descuento especial de un ítem escrito a mano: cómo se lee, cuándo es válido y qué se guarda. Lo usan la web
// (`src/app/descuento-item.tsx`) y la app de Android (`android/nucleo`, `reglas/DescuentoItem.kt`); los vectores de
// paridad (`tests/vectores-movil.test.ts`) los mantienen iguales.
import type { DescuentoItem } from '@/catalogo/tipos';
import { conDosDecimales, leerPesos, leerPorcentaje } from './cifras';
import { pesos } from './precios';

type Tipo = DescuentoItem['tipo'];

/** Lee el texto según el tipo: «15», «15,5 %» o «$5.000». Vacío es 0 (sin descuento). */
export const leerDescuento = (tipo: Tipo, texto: string) => (tipo === 'porcentaje' ? leerPorcentaje(texto) : leerPesos(texto));

/** Descuento que se guarda con lo escrito (ya validado): vacío o 0 lo quita; un porcentaje lleva dos decimales. */
export function descuentoEscrito(tipo: Tipo, texto: string): DescuentoItem | null {
  const valor = leerDescuento(tipo, texto);
  if (!valor) return null;
  return { tipo, valor: tipo === 'porcentaje' ? Math.round(valor * 100) / 100 : valor };
}

/** Mensaje de error de un descuento escrito, o null si es válido. El monto nunca supera el precio unitario. */
export function errorDescuentoItem(tipo: Tipo, texto: string, precioUnitario: number): string | null {
  const n = leerDescuento(tipo, texto);
  if (!Number.isFinite(n) || n < 0) return 'Escribe un número positivo.';
  if (tipo === 'porcentaje') {
    if (n > 100) return 'El descuento no puede superar 100 %.';
    if (!conDosDecimales(n)) return 'Usa como máximo dos decimales.';
    return null;
  }
  if (!Number.isSafeInteger(n)) return 'Escribe un monto entero en pesos.';
  if (n > precioUnitario) return `El descuento no puede superar el precio unitario (${pesos(precioUnitario)}).`;
  return null;
}

