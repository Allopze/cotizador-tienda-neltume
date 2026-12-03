// Datos ficticios de quien recibe: la nota de pedido de Panguipulli no se genera sin ellos (src/negocio/receptor.ts).

/** Tal como se escriben. */
export const RECEPTOR_PRUEBA = { recibeNombre: 'Ana Soto', recibeRut: '11.111.111-1', recibeTelefono: '+56 9 1234 5678' };
/** Tal como los guarda el servidor. */
export const RECEPTOR_GUARDADO = { recibeNombre: 'Ana Soto', recibeRut: '11111111-1', recibeTelefono: '+56912345678' };

/** La acción con quien recibe si es `aprobar` (sobre el despacho que ya traiga); cualquier otra, igual. */
export function conReceptor<T extends Record<string, unknown>>(accion: T): T {
  if (accion.tipo !== 'aprobar') return accion;
  return { ...accion, despacho: { ...RECEPTOR_PRUEBA, ...((accion.despacho as object | undefined) ?? {}) } };
}
