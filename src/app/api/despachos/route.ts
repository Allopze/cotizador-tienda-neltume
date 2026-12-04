import { z } from 'zod';
import { ETAPAS_FILTRO, ORDENES_DESPACHOS, type FiltroEtapa } from '@/negocio/despachos';
import { FABRICAS } from '@/negocio/estado';
import { exigirSesion } from '@/servidor/acceso-autenticado';
import { abrirBaseDatos, ErrorMigracionRequerida } from '@/servidor/base-datos';
import { registrarError } from '@/servidor/errores';
import { respuestaDespachos } from '@/servidor/exportar-despachos';
import { FORMATOS_PLANILLA } from '@/servidor/planilla';
import { listarDespachos } from '@/servidor/repositorio-despachos';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Despachos: pedidos con nota de pedido vigente, con su etapa ya resuelta (PLAN_DESPACHOS.md §2.3). Solo cuentas
// administradoras (las de la tienda); la web y la app solo dibujan lo que reciben.

const sinCache = { 'Cache-Control': 'no-store' };
const booleano = z.enum(['true', 'false']).transform((v) => v === 'true');
const consultaSchema = z.object({
  q: z.string().max(200).optional(),
  etapa: z
    .string()
    .transform((s) => s.split(',').filter(Boolean))
    .pipe(z.array(z.enum(ETAPAS_FILTRO as [FiltroEtapa, ...FiltroEtapa[]])))
    .optional(),
  fabrica: z.enum(FABRICAS).optional(),
  transportista: z.string().max(120).optional(),
  desde: z.iso.date().optional(),
  hasta: z.iso.date().optional(),
  atrasados: booleano.optional(),
  sinGuia: booleano.optional(),
  porFacturar: booleano.optional(),
  completados: booleano.optional(),
  orden: z.enum(ORDENES_DESPACHOS).optional(),
  pagina: z.coerce.number().int().min(1).max(10000).optional(),
  porPagina: z.coerce.number().int().min(1).max(200).optional(),
  id: z.uuid().optional(),
  /** `xlsx`: el listado en Excel; `csv` solo lo piden las apps ya instaladas. */
  formato: z.enum(FORMATOS_PLANILLA).optional(),
  /** Parte del archivo (1, 2…) cuando los pedidos pasan de `MAX_EXPORTACION`. */
  parte: z.coerce.number().int().min(1).max(1000).optional(),
});

const NO_CONFIGURADO = 'El cotizador no está listo. Pide a quien administra el cotizador que lo revise.';

export async function GET(req: Request) {
  const sesion = await exigirSesion(req, { rol: 'admin' });
  if (!sesion.ok) return sesion.respuesta;
  const filtros = consultaSchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!filtros.success)
    return Response.json({ error: 'Filtros inválidos.', codigo: 'solicitud_invalida' }, { status: 400, headers: sinCache });
  const { formato, parte, ...resto } = filtros.data;
  try {
    if (formato) return respuestaDespachos(abrirBaseDatos(), resto, formato, parte);
    const respuesta = listarDespachos(abrirBaseDatos(), resto);
    // Con `id`, la fila de ese pedido: si ya no es uno (anulada, sin nota vigente…), no se encuentra.
    if (resto.id && !respuesta.filas.length)
      return Response.json(
        { error: 'No se encontró el pedido.', codigo: 'no_encontrada' },
        { status: 404, headers: sinCache },
      );
    return Response.json(respuesta, { headers: sinCache });
  } catch (e) {
    registrarError('api/despachos', e);
    if (e instanceof ErrorMigracionRequerida)
      return Response.json({ error: NO_CONFIGURADO, codigo: 'no_configurado' }, { status: 503, headers: sinCache });
    return Response.json(
      { error: 'No se pudo cargar Despachos.', codigo: 'error_interno' },
      { status: 500, headers: sinCache },
    );
  }
}
