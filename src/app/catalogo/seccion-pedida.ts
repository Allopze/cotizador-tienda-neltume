import { SECCIONES, type Seccion } from './secciones';

/**
 * Secciones de quien administra: la navegación lateral solo muestra «Consultar» y «Agregar producto» a los demás y el
 * servidor rechaza sus acciones. Pedidas por URL sin permiso, se muestra la consulta (como en la app).
 */
export const SECCIONES_ADMINISTRACION: ReadonlySet<Seccion> = new Set<Seccion>([
  'importar',
  'modelos',
  'manuales',
  'configuracion',
]);

/** La sección que se muestra para `?seccion=`: la pedida si existe y la cuenta puede verla; si no, «consultar». */
export function seccionPedida(pedida: unknown, puedeAdministrar: boolean): Seccion {
  const seccion = SECCIONES.find((s) => s.id === pedida)?.id;
  return seccion && (puedeAdministrar || !SECCIONES_ADMINISTRACION.has(seccion)) ? seccion : 'consultar';
}
