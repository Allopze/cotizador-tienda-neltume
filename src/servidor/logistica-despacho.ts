import type { Accion, Resultado } from './acciones';
import type { ContextoFacturacion } from './facturacion';
import { ErrorConflicto } from './errores';

// Despachos: fecha programada, guía y seguimiento del despacho de un pedido (acción `logistica_despacho`).
// Esqueleto de la Fase 1: lo implementa SD-1 según PLAN_DESPACHOS.md §3.1.

export async function actualizarLogistica(
  _contexto: ContextoFacturacion,
  _accion: Extract<Accion, { tipo: 'logistica_despacho' }>,
): Promise<Resultado> {
  throw new ErrorConflicto('La logística de despacho todavía no está disponible.', 'estado_invalido');
}
