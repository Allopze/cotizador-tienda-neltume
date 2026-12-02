// Texto de la ganancia (margen) de una línea: la estándar de su categoría, la aplicada y de dónde sale. Lo usan la web
// (`src/app/margenes.tsx`) y la app de Android (`android/nucleo`, `reglas/Ganancia.kt`), con vectores de paridad.
import { margenAPorcentaje } from './cifras';
import { porcentaje, type OrigenMargen } from './precios';

// En pantalla el margen se llama «ganancia» (sobre el costo de fábrica): es la palabra que usan las vendedoras.
export const ORIGEN_GANANCIA: Record<OrigenMargen, string> = {
  linea: ' · cambiada a mano en esta línea',
  cotizacion: ' · cambiada a mano para toda la cotización',
  precio: ' · según el precio unitario fijado a mano',
  categoria: '',
};

/** «Ganancia estándar: 55 % · Ganancia aplicada: 42 % — cambiada a mano en esta línea». Márgenes en fracción. */
export const textoMargen = (estandar: number, aplicado: number, origen: OrigenMargen) =>
  `Ganancia estándar: ${porcentaje(margenAPorcentaje(estandar))} · Ganancia aplicada: ${porcentaje(margenAPorcentaje(aplicado))}${ORIGEN_GANANCIA[origen]}`;

