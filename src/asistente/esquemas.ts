import { z } from 'zod';
import { LARGO_OBSERVACION_ITEM } from '../negocio/limites';
import { FABRICAS } from '../negocio/estado';
const texto = z.string().max(300).nullable();
/** Campos que el modelo a veces devuelve como texto («"2"»): se convierten antes de validar (auditoría BUG-052). */
const CAMPOS_NUMERO = new Set(['cantidad', 'ancho', 'alto', 'valor', 'indice', 'anchoMin', 'anchoMax', 'largo', 'margen']);
/** Listas de la respuesta que no pueden superar los 100 elementos del límite. */
const LISTAS = ['items', 'agregar', 'quitar', 'asignaciones'];
/**
 * Sanea la respuesta cruda del modelo antes de validarla: números que llegaron como texto, frases más largas de lo
 * permitido y listas enormes. Un solo campo así hacía descartar el turno completo (auditoría BUG-052). Se hace aquí y
 * no en el esquema para que este siga siendo convertible a JSON Schema en la definición de la herramienta.
 */
export function normalizarSalida(salida: unknown): unknown {
  if (!salida || typeof salida !== 'object') return salida;
  const copia = structuredClone(salida);
  const normalizarNodos = (valor: unknown): void => {
    if (Array.isArray(valor)) {
      valor.forEach(normalizarNodos);
      return;
    }
    if (!valor || typeof valor !== 'object') return;
    const nodo = valor as Record<string, unknown>;
    for (const [clave, contenido] of Object.entries(nodo)) {
      if (CAMPOS_NUMERO.has(clave) && typeof contenido === 'string' && contenido.trim() !== '' && Number.isFinite(Number(contenido)))
        nodo[clave] = Number(contenido);
      else if (clave === 'fuente' && typeof contenido === 'string') nodo[clave] = contenido.slice(0, 300);
      else if (Array.isArray(contenido) && LISTAS.includes(clave)) {
        if (contenido.length > 100) nodo[clave] = contenido.slice(0, 100);
        normalizarNodos(nodo[clave]);
      } else normalizarNodos(contenido);
    }
  };
  normalizarNodos(copia);
  return copia;
}
/**
 * Fábrica que hace el ítem, solo si la persona la dijo («las Coz Coz van a Santiago»); el servidor la anula si el
 * nombre de la fábrica no está escrito en la conversación.
 */
const fabricaSchema = z.enum(FABRICAS).nullable();
/**
 * Precio de una unidad que la persona escribió para un producto («a $450.000 + IVA»). Igual que el flete, el
 * servidor solo lo acepta si está escrito en la conversación; lo que no está en el catálogo pasa a ser un pedido
 * especial con ese precio.
 */
const precioSchema = z
  .object({
    valor: z.number().nullable(),
    iva: z.enum(['neto', 'incluido']).nullable(),
  })
  .strict();
/**
 * Descuento especial que la persona pidió para un producto («15 % de descuento», «rebájale $20.000 c/u»): un
 * porcentaje o un monto por unidad. Como el precio, el servidor solo lo acepta si la cifra está escrita en la
 * conversación; null lo quita.
 */
const descuentoSchema = z
  .object({
    tipo: z.enum(['porcentaje', 'monto']),
    valor: z.number().nullable(),
  })
  .strict();
export const solicitudSchema = z
  .object({
    modelo: texto,
    madera: texto,
    ancho: z.number().nullable(),
    alto: z.number().nullable(),
    medida: texto,
    tipoMedida: z.enum(['hoja', 'vano', 'no_especificado']).nullable().optional(),
    descripcion: texto.optional(),
    observaciones: z.string().max(LARGO_OBSERVACION_ITEM).nullable().optional(),
    // Se acepta cualquier número y el servidor anula cantidades no enteras o fuera de 1–10.000 (con aviso).
    cantidad: z.number().nullable(),
    /** Frase exacta del mensaje que describe el ítem; el servidor la muestra junto al ítem. */
    fuente: texto.optional(),
    precio: precioSchema.nullable().optional(),
    descuento: descuentoSchema.nullable().optional(),
    fabrica: fabricaSchema.optional(),
    /**
     * Ítem libre: algo que no es carpintería (una bebida, la instalación, un servicio) que se cotiza con su nombre,
     * cantidad y precio, sin madera, medidas ni fábrica. El servidor lo ignora si el nombre existe en el catálogo.
     */
    libre: z.boolean().nullable().optional(),
  })
  .strict();
export const clienteSchema = z
  .object({
    nombre: texto,
    rut: texto,
    // Opcional para no rechazar respuestas que no lo incluyan: si falta se conserva el giro previo.
    giro: texto.optional(),
    telefono: texto,
    direccion: texto,
    comuna: texto,
    proyecto: texto,
  })
  .strict();
const actualizarSchema = z
  .object({ items: z.array(solicitudSchema).max(100), cliente: clienteSchema })
  .strict();
const solicitudCambioSchema = z
  .object({
    modelo: texto.optional(),
    madera: texto.optional(),
    ancho: z.number().nullable().optional(),
    alto: z.number().nullable().optional(),
    medida: texto.optional(),
    cantidad: z.number().nullable().optional(),
    tipoMedida: z.enum(['hoja', 'vano', 'no_especificado']).nullable().optional(),
    descripcion: texto.optional(),
    observaciones: z.string().max(LARGO_OBSERVACION_ITEM).nullable().optional(),
    fuente: texto.optional(),
    precio: precioSchema.nullable().optional(),
    descuento: descuentoSchema.nullable().optional(),
    fabrica: fabricaSchema.optional(),
  })
  .strict();
const clienteCambioSchema = z
  .object({
    nombre: texto.optional(),
    rut: texto.optional(),
    giro: texto.optional(),
    telefono: texto.optional(),
    direccion: texto.optional(),
    comuna: texto.optional(),
    proyecto: texto.optional(),
  })
  .strict();
/**
 * Línea de flete pedida en el chat. Es la única cifra en pesos que la IA devuelve: el servidor solo la acepta
 * si está escrita en la conversación y la guarda neta según `iva`.
 */
const fleteChatSchema = z
  .object({
    descripcion: texto,
    cantidad: z.number().nullable(),
    /** Valor de una unidad, tal como lo escribió la persona. */
    valor: z.number().nullable(),
    /** «+ IVA» o «neto» es "neto"; «IVA incluido» o «con IVA» es "incluido"; null si no lo dice. */
    iva: z.enum(['neto', 'incluido']).nullable(),
  })
  .strict();
export type FleteChat = z.infer<typeof fleteChatSchema>;
const modificarSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            indice: z.number().int().nonnegative(),
            cambios: solicitudCambioSchema,
          })
          .strict(),
      )
      .max(100)
      .optional(),
    agregar: z.array(solicitudSchema).max(100).optional(),
    /**
     * Copias de ítems que ya están en borrador.items («otra igual a la primera», «duplica la Ranco y que la copia
     * sea vidriada», «tres iguales separadas»). Cada copia lleva todos los datos del original (precio propio,
     * descuento, observaciones, fábrica) y queda justo debajo de él; `cambios` modifica solo la copia.
     */
    duplicar: z
      .array(
        z
          .object({
            indice: z.number().int().nonnegative(),
            veces: z.number().int().min(1).max(20).nullable().optional(),
            cambios: solicitudCambioSchema.nullable().optional(),
          })
          .strict(),
      )
      .max(20)
      .optional(),
    quitar: z.array(z.number().int().nonnegative()).max(100).optional(),
    cliente: clienteCambioSchema.optional(),
    /** Agrega o cambia la línea de flete; null la quita. */
    flete: fleteChatSchema.nullable().optional(),
  })
  .strict();
export type ModificacionCotizacion = z.infer<typeof modificarSchema>;
/**
 * Lo que se le pide al modelo: en cada ítem nuevo debe decidir tipoMedida y fuente (null si no aplica).
 * Como campos opcionales, algunos modelos los omitían y se perdía «medida de vano». El servidor sigue
 * aceptando su ausencia (`modificarSchema`).
 */
export const modificarPedidoSchema = modificarSchema.extend({
  agregar: z
    .array(
      solicitudSchema.extend({
        tipoMedida: z.enum(['hoja', 'vano', 'no_especificado']).nullable(),
        fuente: texto,
      }),
    )
    .max(100)
    .optional(),
});
export const aprobarSchema = z.object({ numero: z.number().int().positive() }).strict();
/**
 * Reparto de los ítems de borrador.items entre las fábricas; null quita la fábrica asignada. `modelo` repite el del
 * ítem de ese índice: el servidor lo compara para no cruzar ítems (asignar en el orden en que se nombraron).
 */
export const asignarFabricasSchema = z
  .object({
    asignaciones: z
      .array(
        z.object({ indice: z.number().int().nonnegative(), modelo: z.string().max(300), fabrica: fabricaSchema }).strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
/**
 * Nuevo número de la cotización o de una de sus notas de pedido (la de `fabrica`). `actual` es el número que tiene
 * hoy ese documento si la persona lo nombra; null es el de la cotización de la conversación. El servidor exige que
 * los números estén escritos en el mensaje y pide confirmarlo.
 */
export const cambiarNumeroSchema = z
  .object({
    documento: z.enum(['cotizacion', 'nota']),
    fabrica: fabricaSchema,
    actual: z.number().int().positive().nullable(),
    numero: z.number().int().positive(),
  })
  .strict();
export const responderSchema = z.object({ texto: z.string().min(1).max(2000) }).strict();
/** Extracción de atributos para un producto nuevo. El precio nunca se solicita al LLM. */
export const atributosProductoSchema = z
  .object({
    modelo: z.string().trim().min(1).max(100).nullable(),
    familia: z.enum(['PUERTA', 'MARCO', 'PIEZAS_T', 'MOLDURA']).nullable(),
    madera: z.string().trim().min(1).max(80).nullable(),
    tipo: z.string().trim().max(120).nullable(),
    medida: z.string().trim().max(60).nullable(),
    anchoMin: z.number().finite().nullable(),
    anchoMax: z.number().finite().nullable(),
    largo: z.number().finite().nullable(),
  })
  .strict();
/**
 * Producto nuevo para el catálogo, pedido por el chat («agrega al catálogo la puerta Lican en lenga de 80 a 85 por
 * 2,00; le cuesta $18.200 + IVA y se vende a $36.400 + IVA»). `costo` es lo que cobra la fábrica; `venta`, el precio
 * de venta de una unidad; `margen`, la ganancia en porcentaje tal como está escrita (100 es 100 %). Las cifras se
 * devuelven tal como están escritas: el servidor comprueba que lo estén, calcula el neto, el margen y el precio, y
 * pide confirmar antes de guardar.
 */
export const crearProductoSchema = atributosProductoSchema
  .extend({
    costo: precioSchema.nullable(),
    venta: precioSchema.nullable(),
    margen: z.number().nullable(),
  })
  .strict();
export const salidaSchema = z.discriminatedUnion('name', [
  z.object({ name: z.literal('actualizar_cotizacion'), input: actualizarSchema }).strict(),
  z.object({ name: z.literal('modificar_cotizacion'), input: modificarSchema }).strict(),
  z.object({ name: z.literal('aprobar_cotizacion'), input: aprobarSchema }).strict(),
  z.object({ name: z.literal('asignar_fabricas'), input: asignarFabricasSchema }).strict(),
  z.object({ name: z.literal('cambiar_numero'), input: cambiarNumeroSchema }).strict(),
  z.object({ name: z.literal('crear_producto'), input: crearProductoSchema }).strict(),
  z.object({ name: z.literal('responder'), input: responderSchema }).strict(),
]);
