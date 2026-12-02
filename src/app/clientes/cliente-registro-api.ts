import { rutCompacto } from '@/negocio/cliente';
import type { ClienteRegistrado } from '@/negocio/cliente-registro';
export { combinarReceptorConRegistro } from '@/negocio/facturacion';
import { pedirJSON } from '../solicitud';

/**
 * Consulta si existe un cliente frecuente activo con ese RUT compacto.
 * Si no hay RUT válido/no vacío, devuelve `null` sin consultar (la precarga automática es solo por RUT).
 */
export async function buscarRegistroPorRut(
  rut: string | null | undefined,
  signal?: AbortSignal,
): Promise<ClienteRegistrado | null> {
  if (!rutCompacto(rut ?? null)) return null;
  const { cliente } = await pedirJSON<{ cliente: ClienteRegistrado | null }>(
    `/api/clientes?${new URLSearchParams({ rut: rut! })}`,
    { signal, cache: 'no-store' },
  );
  return cliente ?? null;
}
