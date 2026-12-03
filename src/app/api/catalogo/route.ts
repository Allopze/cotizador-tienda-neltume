import { z } from 'zod';
import { crearLLM } from '@/servidor/ajustes-ia';
import { exigirSesion } from '@/servidor/acceso-autenticado';
import { leerJson } from '@/servidor/cuerpo';
import { ErrorIA } from '@/asistente/errores';
import { atributosProductoSchema } from '@/asistente/esquemas';
import { ErrorCatalogo, cargarCatalogo } from '@/servidor/catalogo';
import { ErrorMigracionRequerida, abrirBaseDatos } from '@/servidor/base-datos';
import { ServicioAltaCatalogo } from '@/servidor/alta-catalogo';
import { Almacen } from '@/servidor/almacen';
import { ErrorUsuario, registrarError } from '@/servidor/errores';
import {
  coincideBusquedaCatalogo,
  normalizarTexto,
  terminosBusquedaCatalogo,
  textoBusquedaCatalogo,
} from '@/servidor/busqueda';
import { leerConfiguracionNegocio } from '@/servidor/configuracion-negocio';
import type { Producto } from '@/catalogo/tipos';
import { ORIGENES_CATALOGO, type OrigenCatalogo } from '@/catalogo/origenes';
import type { LLM } from '@/asistente/llm';
import { precioCatalogo } from '@/negocio/precios';
import { describirBusqueda, filtrarCatalogo, interpretarBusqueda } from '@/catalogo/busqueda';
import { modeloDelCatalogo } from '@/catalogo/resolver';
import { nombreProducto } from '@/app/formato';
import { rangoMedidas } from '@/negocio/limites';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const codigo = z.string().trim().min(1).max(80);
const FAMILIAS = ['PUERTA', 'MARCO', 'PIEZAS_T', 'MOLDURA'] as const;
/**
 * Topes del largo que se aceptan en la solicitud: los de `rangoMedidas`, del más corto al más largo de todas las
 * familias. El tope de la familia del producto (3 m en puertas) lo comprueba el repositorio, con su mensaje.
 */
const LARGO = {
  min: Math.min(...FAMILIAS.map((f) => rangoMedidas(f).min)),
  max: Math.max(...FAMILIAS.map((f) => rangoMedidas(f).max)),
};
const peticionSchema = z.discriminatedUnion('tipo', [
  z
    .object({
      tipo: z.literal('mensaje'),
      id: z.uuid().optional(),
      mensaje: z.string().trim().min(1).max(3000),
    })
    .strict(),
  z
    .object({
      tipo: z.literal('manual'),
      id: z.uuid().optional(),
      producto: atributosProductoSchema
        .extend({
          precioNeto: z.number().positive().max(100_000_000).nullable(),
          // Precio de venta sin IVA fijo; sin él, el producto usa la ganancia de su categoría.
          precioVenta: z.number().int().positive().max(100_000_000).nullable().optional(),
        })
        .strict(),
    })
    .strict(),
  z.object({ tipo: z.literal('confirmar'), id: z.uuid() }).strict(),
  z.object({ tipo: z.literal('cancelar'), id: z.uuid() }).strict(),
  z.object({ tipo: z.literal('listar_manuales') }).strict(),
  z.object({ tipo: z.literal('listar_productos'), q: z.string().trim().max(120).optional() }).strict(),
  z
    .object({
      tipo: z.literal('editar'),
      codigo,
      cambios: z
        .object({
          modelo: z.string().trim().min(1).max(100).optional(),
          familia: z.enum(['PUERTA', 'MARCO', 'PIEZAS_T', 'MOLDURA']).optional(),
          madera: z.string().trim().min(1).max(80).optional(),
          medida: z.string().trim().min(1).max(60).optional(),
          anchoMin: z.number().finite().positive().max(rangoMedidas('PUERTA').max).nullable().optional(),
          anchoMax: z.number().finite().positive().max(rangoMedidas('PUERTA').max).nullable().optional(),
          altoMin: z.number().finite().positive().max(100).nullable().optional(),
          altoMax: z.number().finite().positive().max(100).nullable().optional(),
          largo: z.number().finite().min(LARGO.min).max(LARGO.max).optional(),
          precioNeto: z.number().positive().max(100_000_000).optional(),
          precioVenta: z.number().int().positive().max(100_000_000).nullable().optional(),
          descripcion: z.string().trim().min(1).max(300).optional(),
          tipo: z.string().trim().max(120).nullable().optional(),
        })
        .strict()
        .refine((c) => Object.keys(c).length > 0),
    })
    .strict(),
  z.object({ tipo: z.literal('eliminar'), codigo }).strict(),
  // Vista por modelo: duplicar uno para crear otro parecido y renombrar uno agregado a mano.
  z.object({ tipo: z.literal('listar_modelos') }).strict(),
  z
    .object({
      tipo: z.literal('duplicar_modelo'),
      origen: z.string().trim().min(1).max(100),
      nombre: z.string().trim().min(1).max(100),
      maderas: z.array(z.string().trim().min(1).max(80)).max(30).nullable().optional(),
      factor: z.number().finite().min(0.5).max(3),
    })
    .strict(),
  z
    .object({
      tipo: z.literal('renombrar_modelo'),
      anterior: z.string().trim().min(1).max(100),
      nombre: z.string().trim().min(1).max(100),
    })
    .strict(),
  // Papelera de productos agregados a mano.
  z.object({ tipo: z.literal('listar_eliminados') }).strict(),
  z.object({ tipo: z.literal('restaurar'), codigo }).strict(),
  // Deshace la última importación de una planilla si el catálogo no cambió desde entonces (`versionCatalogo`).
  z
    .object({
      tipo: z.literal('volver_planilla'),
      origen: z.enum(ORIGENES_CATALOGO as [OrigenCatalogo, ...OrigenCatalogo[]]),
      versionCatalogo: z.string().min(1).max(300),
    })
    .strict(),
]);
const sinCache = { 'Cache-Control': 'no-store' };
/** Solo el alta asistida usa la IA: las demás acciones no dependen de que su clave se pueda leer. */
const sinIA: LLM = {
  interpretar: async () => {
    throw new Error('Esta acción no utiliza el asistente.');
  },
};

const consultaSchema = z.object({
  q: z.string().max(100).optional(),
  familia: z.enum(['PUERTA', 'MARCO', 'PIEZAS_T', 'MOLDURA']).optional(),
});
const MAX_RESULTADOS = 300;
const ORDEN_FAMILIAS: string[] = ['PUERTA', 'MARCO', 'PIEZAS_T', 'MOLDURA'];

/** Consulta del catálogo vigente (importado y manual) con el precio unitario que usa la cotización. */
export async function GET(req: Request) {
  const sesion = await exigirSesion(req);
  if (!sesion.ok) return sesion.respuesta;
  const filtros = consultaSchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!filtros.success)
    return Response.json({ error: 'Filtros inválidos.', codigo: 'solicitud_invalida' }, { status: 400 });
  try {
    const catalogo = await cargarCatalogo();
    const consulta = normalizarTexto(filtros.data.q ?? '');
    const manuales = new Set(catalogo.listarManuales().map((p) => p.codigo));
    const todos = catalogo.todos().filter((p) => !filtros.data.familia || p.familia === filtros.data.familia);
    // Primero el código exacto (quien escribe «RAN-O-3-B» busca ese); después, la búsqueda interpretada con las
    // reglas del asistente (alias, tolerancia, medidas dentro del tramo; auditoría 2026-11, N-07).
    const porTexto = (p: Producto, libres: string[]) =>
      coincideBusquedaCatalogo(
        textoBusquedaCatalogo([p.codigo, p.modelo, p.madera, p.tipo, p.medida, p.descripcion]),
        terminosBusquedaCatalogo(libres.join(' ')),
      );
    const exacto = consulta ? todos.filter((p) => normalizarTexto(p.codigo) === consulta) : [];
    let interpretada = interpretarBusqueda(filtros.data.q ?? '', catalogo);
    let coinciden = exacto.length ? exacto : filtrarCatalogo(todos, interpretada, porTexto);
    let sugerida: string | null = null;
    if (!coinciden.length && interpretada.sugerencia) {
      // «ranko»: se muestra lo de Ranco y se dice que se interpretó así.
      const conSugerencia = {
        ...interpretada,
        modelo: interpretada.sugerencia,
        libres: interpretada.libres.filter((p) => modeloDelCatalogo(catalogo, p).posible !== interpretada.sugerencia),
      };
      const alternativa = filtrarCatalogo(todos, conSugerencia, porTexto);
      if (alternativa.length) {
        coinciden = alternativa;
        sugerida = interpretada.sugerencia;
        interpretada = conSugerencia;
      }
    }
    // Orden de lectura, no de código: modelo, madera, alto y luego ancho («CAL-O-1-B» no va tras «CAL-O-9-A»).
    const orden = new Intl.Collator('es-CL', { numeric: true, sensitivity: 'base' });
    const familia = (f: string) => {
      const i = ORDEN_FAMILIAS.indexOf(f);
      return i < 0 ? ORDEN_FAMILIAS.length : i;
    };
    // Quien busca un código lo busca a él: el exacto primero, después su prefijo, y el resto en orden
    // de lectura («HUIL-O-3-B» quedaba quinto de ocho, detrás de otras maderas del mismo modelo).
    const cercania = (p: Producto) => {
      if (!consulta) return 0;
      const codigo = normalizarTexto(p.codigo);
      if (codigo === consulta) return 0;
      return codigo.startsWith(consulta) ? 1 : 2;
    };
    coinciden.sort(
      (a, b) =>
        cercania(a) - cercania(b) ||
        familia(a.familia) - familia(b.familia) ||
        orden.compare(a.modelo, b.modelo) ||
        orden.compare(a.madera, b.madera) ||
        a.largo - b.largo ||
        orden.compare(a.medida, b.medida),
    );
    const reglas = leerConfiguracionNegocio(abrirBaseDatos()).reglas;
    // Resumen por modelo y madera: con muchos resultados, la pantalla muestra estos grupos para elegir.
    const grupos = new Map<string, { modelo: string; madera: string; familia: string; total: number; anchoMin: number | null; anchoMax: number | null; altoMin: number; altoMax: number }>();
    for (const p of coinciden) {
      const clave = `${p.modelo}|${p.madera}`;
      const g = grupos.get(clave);
      const altoMin = p.altoMin ?? p.largo,
        altoMax = p.altoMax ?? p.largo;
      if (!g)
        grupos.set(clave, { modelo: p.modelo, madera: p.madera, familia: p.familia, total: 1, anchoMin: p.anchoMin, anchoMax: p.anchoMax, altoMin, altoMax });
      else {
        g.total++;
        if (p.anchoMin !== null) g.anchoMin = g.anchoMin === null ? p.anchoMin : Math.min(g.anchoMin, p.anchoMin);
        if (p.anchoMax !== null) g.anchoMax = g.anchoMax === null ? p.anchoMax : Math.max(g.anchoMax, p.anchoMax);
        g.altoMin = Math.min(g.altoMin, altoMin);
        g.altoMax = Math.max(g.altoMax, altoMax);
      }
    }
    const lectura = consulta ? describirBusqueda(interpretada, nombreProducto) : '';
    return Response.json(
      {
        total: coinciden.length,
        interpretacion: lectura || null,
        sugerencia: sugerida,
        grupos: [...grupos.values()].slice(0, 60),
        productos: coinciden.slice(0, MAX_RESULTADOS).map((p) => ({
          codigo: p.codigo,
          modelo: p.modelo,
          familia: p.familia,
          tipo: p.tipo,
          madera: p.madera,
          medida: p.medida,
          anchoMin: p.anchoMin,
          anchoMax: p.anchoMax,
          largo: p.largo,
          altoMin: p.altoMin ?? null,
          altoMax: p.altoMax ?? null,
          descripcion: p.descripcion,
          // La misma fórmula que la cotización (auditoría BUG-034 y 2026-11, H16).
          unitario: precioCatalogo(p, reglas).precio,
          manual: manuales.has(p.codigo),
        })),
      },
      { headers: sinCache },
    );
  } catch (error) {
    if (error instanceof ErrorMigracionRequerida || error instanceof ErrorCatalogo) {
      registrarError('api/catalogo', error);
      return Response.json(
        {
          error: 'El catálogo no está disponible. Pide a quien administra el cotizador que lo revise.',
          codigo: 'no_configurado',
        },
        { status: 503 },
      );
    }
    registrarError('api/catalogo', error);
    return Response.json({ error: 'No se pudo leer el catálogo.', codigo: 'error_interno' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const sesion = await exigirSesion(req, { escritura: true });
  if (!sesion.ok) return sesion.respuesta;
  const cuerpo = await leerJson(req);
  if (!cuerpo.ok) return cuerpo.respuesta;
  const parsed = peticionSchema.safeParse(cuerpo.valor);
  if (!parsed.success)
    return Response.json({ error: 'Solicitud inválida.', codigo: 'solicitud_invalida' }, { status: 400 });
  const { id: usuarioId, nombre, email } = sesion.usuario;
  try {
    const catalogo = await cargarCatalogo();
    const peticion = parsed.data;
    if (
      (peticion.tipo === 'listar_productos' || peticion.tipo === 'editar') &&
      sesion.usuario.rol !== 'admin'
    )
      return Response.json(
        {
          error: 'Solo quien administra el catálogo puede modificar productos importados.',
          codigo: 'sin_permiso',
        },
        { status: 403, headers: sinCache },
      );
    if ((peticion.tipo === 'duplicar_modelo' || peticion.tipo === 'renombrar_modelo') && sesion.usuario.rol !== 'admin')
      return Response.json(
        { error: 'Solo quien administra el catálogo puede crear o renombrar modelos.', codigo: 'sin_permiso' },
        { status: 403, headers: sinCache },
      );
    if (peticion.tipo === 'volver_planilla' && sesion.usuario.rol !== 'admin')
      return Response.json(
        { error: 'Solo quien administra puede importar el catálogo.', codigo: 'sin_permiso' },
        { status: 403, headers: sinCache },
      );
    if (peticion.tipo === 'listar_modelos')
      return Response.json({ modelos: catalogo.listarModelos() }, { headers: sinCache });
    if (peticion.tipo === 'duplicar_modelo')
      return Response.json(
        catalogo.duplicarModelo(
          { origen: peticion.origen, nombre: peticion.nombre, maderas: peticion.maderas ?? null, factor: peticion.factor },
          usuarioId,
        ),
        { headers: sinCache },
      );
    if (peticion.tipo === 'renombrar_modelo')
      return Response.json(catalogo.renombrarModelo(peticion.anterior, peticion.nombre), { headers: sinCache });
    if (peticion.tipo === 'listar_manuales')
      return Response.json({ productos: catalogo.listarManuales() }, { headers: sinCache });
    // Gestionar catálogo muestra el precio de venta con que se cotiza cada producto (`unitario`, la misma regla que la
    // cotización) y su precio fijo explícito: null si no tiene, para que la pantalla lo quite al editarlo.
    const conVenta = <P extends Producto>(p: P) => {
      const reglas = leerConfiguracionNegocio(abrirBaseDatos()).reglas;
      return { ...p, precioVenta: p.precioVenta ?? null, unitario: precioCatalogo(p, reglas).precio };
    };
    if (peticion.tipo === 'listar_productos') {
      const lista = catalogo.listarAdministrables(peticion.q);
      return Response.json({ ...lista, productos: lista.productos.map(conVenta) }, { headers: sinCache });
    }
    if (peticion.tipo === 'editar')
      return Response.json(
        { producto: conVenta(catalogo.editarProducto(peticion.codigo, peticion.cambios)) },
        { headers: sinCache },
      );
    if (peticion.tipo === 'eliminar') {
      catalogo.eliminarManual(peticion.codigo);
      return Response.json({ eliminado: peticion.codigo }, { headers: sinCache });
    }
    if (peticion.tipo === 'listar_eliminados')
      return Response.json({ productos: catalogo.productosEliminados() }, { headers: sinCache });
    if (peticion.tipo === 'restaurar')
      return Response.json({ producto: catalogo.restaurarProducto(peticion.codigo) }, { headers: sinCache });
    if (peticion.tipo === 'volver_planilla') {
      // Con el bloqueo del almacén, como una importación: no cambia el catálogo en medio de una emisión.
      const anterior = await new Almacen().restaurarImportacion(peticion.origen, peticion.versionCatalogo);
      return Response.json(
        { restaurada: anterior, versionCatalogo: catalogo.version },
        { headers: sinCache },
      );
    }
    // La clave de la IA se lee solo para el alta asistida: si no se puede leer, el alta manual sigue funcionando.
    const servicio = new ServicioAltaCatalogo(
      abrirBaseDatos(),
      catalogo,
      peticion.tipo === 'mensaje' ? crearLLM() : sinIA,
    );
    if (peticion.tipo === 'mensaje')
      return Response.json(await servicio.mensaje(peticion.id, peticion.mensaje, usuarioId), {
        headers: sinCache,
      });
    if (peticion.tipo === 'manual')
      return Response.json(servicio.proponerManual(peticion.id, peticion.producto, usuarioId), {
        headers: sinCache,
      });
    if (peticion.tipo === 'cancelar') {
      servicio.cancelar(peticion.id, usuarioId);
      return Response.json({ cancelado: true }, { headers: sinCache });
    }
    return Response.json(
      { producto: servicio.confirmar(peticion.id, usuarioId, nombre || email) },
      { headers: sinCache },
    );
  } catch (error) {
    if (error instanceof ErrorMigracionRequerida || error instanceof ErrorCatalogo) {
      registrarError('api/catalogo', error);
      return Response.json(
        {
          error: 'El catálogo no está disponible. Pide a quien administra el cotizador que lo revise.',
          codigo: 'no_configurado',
        },
        { status: 503 },
      );
    }
    if (error instanceof ErrorIA) {
      if (error.tecnico) registrarError('api/catalogo', `${error.codigo}: ${error.tecnico}`);
      return Response.json({ error: error.message, codigo: error.codigo }, { status: error.status });
    }
    if (error instanceof ErrorUsuario)
      return Response.json({ error: error.message, codigo: error.codigo }, { status: error.status });
    registrarError('api/catalogo', error);
    return Response.json(
      {
        error: 'No se pudo completar la operación. El catálogo se conserva sin cambios.',
        codigo: 'error_interno',
      },
      { status: 500 },
    );
  }
}
