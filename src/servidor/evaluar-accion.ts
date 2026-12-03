import { z } from 'zod';
import type { ContextoLLM } from '../asistente/llm';
import { contextoSeguro } from '../asistente/llm';
import { salidaSchema } from '../asistente/esquemas';
import { mapaCatalogo } from '../catalogo/mapa';
import {
  aliasMaderasCatalogo,
  aliasModelosCatalogo,
  maderasCatalogo,
  modelosCatalogo,
  type CatalogoConsultable,
} from '../catalogo/resolver';
import { clienteVacio, type Producto, type SolicitudItem } from '../catalogo/tipos';
import { FABRICAS, operacionDe, type Cotizacion, type EstadoOperativo } from '../negocio/estado';
import { MARGENES_INICIALES, REGLAS } from '../negocio/precios';
import { fechaLocal } from '../negocio/vigencia';
import { proponerCatalogoPorChat } from './catalogo-chat';
import { proponerClientePorChat, type ConsultasChat } from './consultas-chat';
import type { ClienteRegistrado } from '../negocio/cliente-registro';
import { proponerCotizacionPorChat } from './cotizacion-chat';
import { ErrorUsuario } from './errores';
import { proponerOperacionPorChat } from './operacion-chat';
import { proponerProductoPorChat, type AltaProductosChat } from './producto-chat';

// Evaluación de las acciones del chat general (crear productos, la cotización misma, lo que pasa después de aprobar)
// con la IA real: cada caso es un mensaje sobre una cotización de ejemplo y la acción que debería proponerse. La
// salida de la IA pasa por las mismas funciones del servidor que en la app, así que se mide lo que vería la persona.

const itemCaso = z
  .object({
    modelo: z.string(),
    madera: z.string(),
    ancho: z.number().nullable().default(0.8),
    alto: z.number().nullable().default(2),
    cantidad: z.number().int().default(2),
  })
  .strict();
export const casoAccionSchema = z
  .object({
    id: z.string().min(1),
    descripcion: z.string().min(1),
    cotizacion: z
      .object({
        estado: z.enum(['borrador', 'emitida', 'aprobada']).default('borrador'),
        numero: z.number().int().positive().nullable().default(null),
        items: z.array(itemCaso).default([]),
        total: z.number().int().nonnegative().default(1_000_000),
        pagos: z.array(z.object({ id: z.string(), monto: z.number().int(), fecha: z.string() }).strict()).default([]),
        operacion: z.string().optional(),
        notas: z.array(z.object({ fabrica: z.enum(FABRICAS), numero: z.number().int() }).strict()).default([]),
        documento: z.enum(['factura', 'boleta']).nullable().default(null),
      })
      .strict()
      .default({ estado: 'borrador', numero: null, items: [], total: 1_000_000, pagos: [], notas: [], documento: null }),
    mensaje: z.string().min(1),
    esperado: z
      .object({
        /** Herramienta que debe usar la IA; ausente, cualquiera (con `sinPropuesta`, basta que no proponga nada). */
        herramienta: z.string().optional(),
        /** Campos de la acción propuesta (sin id ni versión); los textos se comparan sin tildes ni separadores. */
        accion: z.record(z.string(), z.unknown()).optional(),
        /** crear_producto: campos de la propuesta (`producto`, `precioVenta`, `fijo`…). */
        producto: z.record(z.string(), z.unknown()).optional(),
        /** No debe proponerse ninguna acción (falta un dato o no es un pedido de acción). */
        sinPropuesta: z.literal(true).optional(),
      })
      .strict(),
  })
  .strict();
export const casosAccionSchema = z.array(casoAccionSchema).min(1);
export type CasoAccion = z.infer<typeof casoAccionSchema>;

/** «$HOY», «$AYER» y «$ANIO» en lo esperado: las fechas relativas se comparan con el día en que corre la evaluación. */
function conFechas<T>(valor: T, ahora = new Date()): T {
  const hoy = fechaLocal(ahora);
  const ayer = fechaLocal(new Date(ahora.getTime() - 86_400_000));
  const texto = JSON.stringify(valor)
    .replaceAll('$HOY', hoy)
    .replaceAll('$AYER', ayer)
    .replaceAll('$ANIO', hoy.slice(0, 4));
  return JSON.parse(texto) as T;
}

/** La cotización de ejemplo del caso, con lo que leen las acciones (estado, ítems, montos, pagos, notas). */
export function cotizacionDeCaso(caso: CasoAccion): Cotizacion {
  const c = caso.cotizacion;
  const solicitudes: SolicitudItem[] = c.items.map((i) => ({ ...i, medida: null, tipoMedida: 'hoja' }));
  return {
    id: '00000000-0000-4000-8000-000000000001',
    numero: c.numero,
    estado: c.estado,
    cliente: { ...clienteVacio(), nombre: 'Cliente de prueba' },
    solicitudes,
    montos: { lineas: solicitudes.map(() => ({})), total: c.total, subtotal: c.total, neto: c.total, iva: 0, descuento: 0, descuentoPorcentaje: 0, flete: 0 },
    incompletos: [],
    historial: [],
    pagos: c.pagos,
    notas: c.notas.map((n) => ({ ...n, pdf: '', montos: {}, fecha: '', despacho: null, observaciones: null, anulada: false })),
    facturacion: { estado: 'pendiente', documento: c.documento, receptor: null },
    ...(c.operacion ? { estadoOperativo: c.operacion as EstadoOperativo } : {}),
    reemplazadaPor: null,
    origen: null,
    actualizada: '2026-01-01T00:00:00.000Z',
  } as unknown as Cotizacion;
}

/** El contexto que la app le envía a la IA con esta cotización abierta. */
export function contextoDeCaso(caso: CasoAccion, catalogo: CatalogoConsultable): ContextoLLM {
  const q = cotizacionDeCaso(caso);
  return contextoSeguro(
    caso.mensaje,
    q.solicitudes,
    q.cliente,
    modelosCatalogo(catalogo),
    maderasCatalogo(catalogo),
    [],
    'cotizacion_nueva',
    null,
    {
      modelos: aliasModelosCatalogo(catalogo),
      maderas: aliasMaderasCatalogo(catalogo),
      catalogo: mapaCatalogo(catalogo),
      ...(q.numero !== null
        ? {
            documentos: {
              estado: q.estado,
              numero: q.numero,
              notas: q.notas.map((n) => ({ fabrica: n.fabrica ?? null, numero: n.numero })),
              ...(q.estado === 'aprobada' ? { operacion: operacionDe(q) } : {}),
              hoy: fechaLocal(new Date()),
            },
          }
        : {}),
    },
  );
}

/**
 * Alta del catálogo sin base: arma la propuesta con los datos o dice qué falta, como el alta real. Los cambios del
 * catálogo buscan en `productos` (el catálogo real), sin productos manuales ni papelera.
 */
const altaSimulada = (productos: Producto[]): AltaProductosChat => ({
  catalogo: {
    productos: () => productos,
    manuales: () => new Set(),
    eliminados: () => [],
    modelos: () => [...new Set(productos.map((p) => p.modelo))],
  },
  proponer(datos) {
    const faltan = [
      !datos.modelo && 'el nombre del modelo',
      !datos.familia && 'si es puerta, marco, piezas T o moldura',
      !datos.madera && 'la madera',
      datos.familia === 'PUERTA' && (datos.anchoMin == null || datos.anchoMax == null) && 'el ancho',
      datos.familia && datos.familia !== 'PUERTA' && !datos.medida && 'la medida',
      datos.largo == null && 'el alto o largo',
    ].filter(Boolean);
    if (faltan.length) throw new ErrorUsuario(`Para preparar el producto necesito ${faltan.join(', ')}.`);
    const producto: Producto = {
      codigo: 'IA-EVAL',
      modelo: datos.modelo!.toUpperCase(),
      familia: datos.familia!,
      tipo: datos.tipo,
      madera: datos.madera!.toUpperCase(),
      medida: datos.familia === 'PUERTA' ? `${datos.anchoMin} A ${datos.anchoMax}` : datos.medida!,
      anchoMin: datos.anchoMin,
      anchoMax: datos.anchoMax,
      largo: datos.largo!,
      precioNeto: datos.precioNeto!,
      ...(datos.precioVenta != null ? { precioVenta: datos.precioVenta } : {}),
      descripcion: `${datos.modelo} ${datos.madera}`.toUpperCase(),
      filaOrigen: 0,
    };
    return { id: 'eval', propuesta: producto, avisos: [] };
  },
  reglas: () => ({ ...REGLAS, margenes: MARGENES_INICIALES }),
});

/** Clientes frecuentes de ejemplo para los casos (Despachos no se consulta: se mide la consulta de la IA). */
const registrado = (id: string, nombre: string, rut: string | null): ClienteRegistrado => ({
  id, nombre, rut, giro: null, telefono: null, direccion: null, comuna: null, correo: null, notas: null,
  documentoHabitual: null, receptorFacturacion: null, creado: '2026-01-01T00:00:00.000Z',
  actualizado: '2026-01-01T00:00:00.000Z', creadoPor: null, actualizadoPor: null,
});
const consultasSimuladas: ConsultasChat = {
  clientes: () => [
    registrado('00000000-0000-4000-8000-0000000000c1', 'Constructora Sur SpA', '76.111.111-6'),
    registrado('00000000-0000-4000-8000-0000000000c2', 'Juan Pérez', '12.345.678-5'),
  ],
  despachos: () => ({ filas: [], total: 0, pagina: 1, porPagina: 10, conteos: { produccion: 0, lista: 0, despachada: 0, completada: 0 } }),
};

export interface ResultadoAccion {
  herramienta: string | null;
  /** La acción propuesta sin id ni versión, o null si no se propuso ninguna. */
  accion: Record<string, unknown> | null;
  producto: Record<string, unknown> | null;
  texto: string;
}

/** Lo que haría el servidor con la salida de la IA para este caso. */
export function resultadoDeSalida(caso: CasoAccion, salida: unknown, productos: Producto[] = []): ResultadoAccion {
  const parsed = salidaSchema.safeParse(salida);
  if (!parsed.success) return { herramienta: null, accion: null, producto: null, texto: 'Salida inválida' };
  const res = parsed.data;
  const q = cotizacionDeCaso(caso);
  const textos = [caso.mensaje];
  if (res.name === 'crear_producto') {
    const r = proponerProductoPorChat(altaSimulada(productos), res.input, textos);
    return { herramienta: res.name, accion: null, producto: (r.confirmarProducto as unknown as Record<string, unknown>) ?? null, texto: r.texto };
  }
  // Despachos: se mide la consulta que armó la IA (sus filtros), que es lo que el servidor usa tal cual.
  if (res.name === 'consultar_ajustes')
    return { herramienta: res.name, accion: { tipo: 'consultar_ajustes', ...res.input }, producto: null, texto: '' };
  if (res.name === 'consultar_despachos')
    return { herramienta: res.name, accion: { tipo: 'consultar_despachos', ...res.input }, producto: null, texto: '' };
  if (res.name === 'gestionar_cliente') {
    const r = proponerClientePorChat(consultasSimuladas, q, res.input, textos, true);
    return { herramienta: res.name, accion: r.propuesta?.accion ?? null, producto: null, texto: r.texto };
  }
  if (res.name === 'gestionar_operacion' || res.name === 'gestionar_cotizacion' || res.name === 'gestionar_catalogo') {
    const r =
      res.name === 'gestionar_operacion'
        ? proponerOperacionPorChat(q, res.input, textos)
        : res.name === 'gestionar_catalogo'
          ? proponerCatalogoPorChat(altaSimulada(productos), res.input, textos, true)
          : proponerCotizacionPorChat(q, res.input, textos, {
              admin: true,
              describir: (s) => [s.modelo, s.madera].filter(Boolean).join(' '),
            });
    return { herramienta: res.name, accion: r.propuesta?.accion ?? null, producto: null, texto: r.texto };
  }
  return { herramienta: res.name, accion: null, producto: null, texto: res.name === 'responder' ? res.input.texto : '' };
}

/** Texto comparable: sin tildes ni mayúsculas, y sin puntos, guiones o espacios dentro de una cifra (RUT, teléfono). */
const comparable = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/(?<=[\dk+])[.\-\s](?=[\dk])/g, '')
    .replace(/\s+/g, ' ')
    .trim();
/** Diferencias de `obtenido` respecto de lo `esperado` (parcial: solo las claves esperadas), con su ruta. */
function diferencias(esperado: unknown, obtenido: unknown, ruta: string): string[] {
  if (esperado !== null && typeof esperado === 'object' && !Array.isArray(esperado)) {
    if (obtenido === null || typeof obtenido !== 'object') return [`${ruta}: se esperaba ${JSON.stringify(esperado)}, llegó ${JSON.stringify(obtenido)}`];
    return Object.entries(esperado).flatMap(([k, v]) =>
      diferencias(v, (obtenido as Record<string, unknown>)[k], ruta ? `${ruta}.${k}` : k),
    );
  }
  if (Array.isArray(esperado)) {
    if (!Array.isArray(obtenido) || obtenido.length !== esperado.length)
      return [`${ruta}: se esperaba ${JSON.stringify(esperado)}, llegó ${JSON.stringify(obtenido)}`];
    return esperado.flatMap((v, i) => diferencias(v, obtenido[i], `${ruta}[${i}]`));
  }
  const igual =
    typeof esperado === 'string' && typeof obtenido === 'string'
      ? comparable(esperado) === comparable(obtenido)
      : typeof esperado === 'number' && typeof obtenido === 'number'
        ? Math.abs(esperado - obtenido) < 1e-9
        : esperado === obtenido;
  return igual ? [] : [`${ruta}: se esperaba ${JSON.stringify(esperado)}, llegó ${JSON.stringify(obtenido)}`];
}

/** Errores del resultado frente a lo esperado del caso; vacío si está bien. */
export function evaluarResultado(caso: CasoAccion, r: ResultadoAccion, ahora = new Date()): string[] {
  const e = conFechas(caso.esperado, ahora);
  const errores: string[] = [];
  if (e.herramienta && r.herramienta !== e.herramienta)
    errores.push(`herramienta: se esperaba ${e.herramienta}, llegó ${r.herramienta ?? 'ninguna'}`);
  if (e.sinPropuesta) {
    if (r.accion || r.producto) errores.push(`propuso ${JSON.stringify(r.accion ?? r.producto)} y no debía proponer nada`);
    return errores;
  }
  if (e.accion) {
    if (!r.accion) errores.push(`no propuso la acción (respondió: «${r.texto.slice(0, 160)}»)`);
    else errores.push(...diferencias(e.accion, r.accion, 'accion'));
  }
  if (e.producto) {
    if (!r.producto) errores.push(`no propuso el producto (respondió: «${r.texto.slice(0, 160)}»)`);
    else errores.push(...diferencias(e.producto, r.producto, 'producto'));
  }
  return errores;
}
