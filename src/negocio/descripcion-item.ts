// Descripción de un ítem de la cotización: la que se muestra, la que arma el sistema y la que se guarda cuando la
// persona la escribe a mano. La usan la web (`cotizacion-panel.tsx`) y la app de Android (`android/nucleo`,
// `reglas/DescripcionItem.kt`); `tests/vectores-movil.test.ts` las mantiene a la par.
import { nombreProducto } from '@/app/formato';
import type { Cotizacion } from './estado';
import { esPersonalizado } from './personalizados';
import { descripcionLinea } from './precios';

/** Línea valorizada que corresponde al ítem i (los incompletos no tienen línea). */
export function lineaDe(q: Pick<Cotizacion, 'incompletos' | 'montos'>, i: number) {
  const pendiente = q.incompletos.find((p) => p.indice === i);
  if (pendiente) return { pendiente, linea: null };
  const porIndice = q.montos.lineas.find((l) => l.indice === i);
  if (porIndice) return { pendiente, linea: porIndice };
  const index = i - q.incompletos.filter((p) => p.indice < i).length;
  return { pendiente, linea: q.montos.lineas[index] ?? null };
}

type ConItems = Pick<Cotizacion, 'incompletos' | 'montos' | 'solicitudes'>;

/** Nombre del ítem tal como se ve en la cotización. */
export const descripcionItem = (q: ConItems, i: number) => {
  const { linea } = lineaDe(q, i);
  return nombreProducto(
    (linea && descripcionLinea(linea)) ||
      q.solicitudes[i]?.descripcion ||
      q.solicitudes[i]?.modelo ||
      'Producto por definir',
  );
};

/**
 * Descripción que arma el sistema para el ítem, sin la escrita a mano. Un ítem pendiente se muestra con su modelo;
 * null si aún no tiene modelo.
 */
export function descripcionGenerada(q: ConItems, i: number) {
  const { linea } = lineaDe(q, i);
  if (!linea) return q.solicitudes[i]?.modelo || null;
  // Un personalizado se describe con su nombre y madera (servicio.ts, `recalcular`).
  return esPersonalizado(q.solicitudes[i])
    ? linea.producto.descripcion
    : descripcionLinea({ ...linea, descripcionDocumento: null });
}

/**
 * Descripción para el documento que se guarda: vacía o igual a la generada queda en null, así el documento
 * sigue al ítem si después cambian el modelo, la madera o las medidas.
 */
export function descripcionAGuardar(q: ConItems, i: number, texto: string) {
  const v = texto.trim();
  const generada = descripcionGenerada(q, i);
  return !v || (generada !== null && (v === generada || v === nombreProducto(generada))) ? null : v;
}

/**
 * Texto con que abre el campo «Descripción para el documento»: el que se ve, para retocarlo, también en un ítem
 * pendiente (su modelo); sin modelo aún no hay descripción y abre vacío.
 */
export function descripcionEditable(q: ConItems, i: number) {
  const s = q.solicitudes[i];
  const { linea } = lineaDe(q, i);
  return s?.descripcion || (linea || s?.modelo ? descripcionItem(q, i) : '');
}
