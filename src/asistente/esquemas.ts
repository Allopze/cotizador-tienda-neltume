import { z } from 'zod';
import { LARGO_OBSERVACION_ITEM } from '../negocio/limites';
import { FABRICAS } from '../negocio/estado';
import { LARGO_TITULO_SEPARADOR, MAX_SEPARADORES, TIPOS_SEPARADOR } from '../negocio/separadores';
const texto = z.string().max(300).nullable();
/** Campos que el modelo a veces devuelve como texto («"2"»): se convierten antes de validar (auditoría BUG-052). */
const CAMPOS_NUMERO = new Set(['cantidad', 'ancho', 'alto', 'valor', 'indice', 'anchoMin', 'anchoMax', 'largo', 'margen', 'monto', 'porcentaje', 'hasta', 'antesDeItem', 'antesDeNuevo']);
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
/**
 * Espacios en blanco, títulos y líneas entre los ítems del detalle, pedidos en el chat («pon el título Puertas sobre
 * la primera», «una línea entre las puertas y los marcos»). Los índices de cambiar y quitar son los de
 * borrador.separadores; un separador nuevo va antes del ítem `antesDeItem` (índice de borrador.items) o del ítem nuevo
 * `antesDeNuevo` (posición en agregar); sin ninguno, al final.
 */
const separadoresChatSchema = z
  .object({
    agregar: z
      .array(
        z
          .object({
            tipo: z.enum(TIPOS_SEPARADOR),
            texto: z.string().max(LARGO_TITULO_SEPARADOR).nullable(),
            antesDeItem: z.number().int().nonnegative().nullable(),
            antesDeNuevo: z.number().int().nonnegative().nullable(),
          })
          .strict(),
      )
      .max(20)
      .optional(),
    cambiar: z
      .array(
        z
          .object({
            indice: z.number().int().nonnegative(),
            tipo: z.enum(TIPOS_SEPARADOR).optional(),
            texto: z.string().max(LARGO_TITULO_SEPARADOR).nullable().optional(),
          })
          .strict(),
      )
      .max(MAX_SEPARADORES)
      .optional(),
    quitar: z.array(z.number().int().nonnegative()).max(MAX_SEPARADORES).optional(),
  })
  .strict();
export type SeparadoresChat = z.infer<typeof separadoresChatSchema>;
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
    separadores: separadoresChatSchema.optional(),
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
/** Acciones de una cotización aprobada (o emitida, en el estado comercial) que el chat propone para confirmar. */
export const ACCIONES_OPERACION = [
  'registrar_pago',
  'anular_pago',
  'generar_nota',
  'despacho',
  'datos_facturacion',
  'marcar_facturada',
  'avanzar_operacion',
  'retroceder_operacion',
  'estado_comercial',
  'logistica',
  'comentario',
] as const;
export const PASOS_OPERACION = ['iniciar_produccion', 'produccion_terminada', 'lista_despacho', 'despachada', 'completada'] as const;
const textoCorto = (max: number) => z.string().max(max).nullable().optional();
/**
 * Lo que pasa después de aprobar, pedido por chat («registra un pago de $500.000», «genera la nota de Santiago», «ya
 * salió, guía 12345»). `accion` dice qué hacer; cada campo sirve solo a algunas acciones y lo demás se omite. Las
 * cifras y los datos van tal como están escritos: el servidor los comprueba, arma la acción y pide confirmarla.
 */
export const operacionSchema = z
  .object({
    accion: z.enum(ACCIONES_OPERACION),
    /** Pago o pago a anular: el monto tal como está escrito. */
    monto: z.number().nullable().optional(),
    /** Fecha del pago, de la salida del despacho, de la factura o del despacho programado: AAAA-MM-DD. */
    fecha: textoCorto(10),
    fabrica: fabricaSchema.optional(),
    paso: z.enum(PASOS_OPERACION).nullable().optional(),
    /** Observación del pago, motivo de retroceder o anular un pago, o texto del comentario interno. */
    texto: textoCorto(2000),
    despacho: z
      .object({
        direccion: textoCorto(300),
        transporte: textoCorto(120),
        entregaComprometida: textoCorto(120),
        destino: textoCorto(300),
        recibeNombre: textoCorto(120),
        recibeRut: textoCorto(20),
        recibeTelefono: textoCorto(30),
      })
      .strict()
      .nullable()
      .optional(),
    documento: z.enum(['factura', 'boleta']).nullable().optional(),
    receptor: z
      .object({
        razonSocial: textoCorto(300),
        rut: textoCorto(300),
        giro: textoCorto(300),
        direccion: textoCorto(300),
        comuna: textoCorto(300),
        correo: textoCorto(300),
      })
      .strict()
      .nullable()
      .optional(),
    /** N° de la factura o boleta emitida. */
    numeroDocumento: textoCorto(120),
    guia: textoCorto(30),
    seguimiento: textoCorto(60),
    estadoComercial: z.enum(['seguimiento', 'rechazada']).nullable().optional(),
  })
  .strict();
/** Acciones sobre la cotización misma que el chat propone para confirmar (emitir, duplicar, anular, ganancia…). */
export const ACCIONES_COTIZACION = [
  'emitir',
  'duplicar',
  'eliminar',
  'anular',
  'desaprobar',
  'regenerar_pdf',
  'reordenar',
  'ganancia',
] as const;
/**
 * La cotización misma, pedida por chat: «emítela», «duplica la 340», «anúlala porque…», «pon la Molco primero»,
 * «ponle 40 % de ganancia a la Molco», «30 % de ganancia en toda la cotización». Cada campo sirve solo a algunas
 * acciones; lo demás se omite. Los índices son los de borrador.items.
 */
export const cotizacionSchema = z
  .object({
    accion: z.enum(ACCIONES_COTIZACION),
    /** Motivo de anular. */
    texto: textoCorto(300),
    /** PDF que se vuelve a generar. */
    documento: z.enum(['cotizacion', 'nota']).nullable().optional(),
    fabrica: fabricaSchema.optional(),
    /** Reordenar: el ítem que se mueve y la posición a la que va (índices desde 0). */
    indice: z.number().int().nonnegative().nullable().optional(),
    hasta: z.number().int().nonnegative().nullable().optional(),
    /** Ganancia: los ítems a los que se aplica; null u omitido, a toda la cotización. */
    indices: z.array(z.number().int().nonnegative()).max(100).nullable().optional(),
    /** Ganancia en porcentaje tal como está escrita (40 es 40 %). */
    porcentaje: z.number().nullable().optional(),
    /** Ganancia: volver a la normal (la de la categoría o el precio fijo del producto). */
    restaurar: z.boolean().optional(),
  })
  .strict();
/** Cambios del catálogo pedidos por chat (los productos nuevos van en crear_producto). */
export const ACCIONES_CATALOGO = [
  'editar_producto',
  'eliminar_producto',
  'restaurar_producto',
  'duplicar_modelo',
  'renombrar_modelo',
] as const;
/**
 * El catálogo, pedido por chat: «la Molco oregón de 80 a 85 ahora cuesta $105.000 + IVA», «véndela a $210.000»,
 * «borra la Lican en lenga», «crea el modelo Pucón igual que la Molco, 10 % más caro», «renombra la Lican a Licán
 * Ray». `producto` identifica el producto como lo dice la persona; el servidor lo busca en el catálogo.
 */
export const catalogoSchema = z
  .object({
    accion: z.enum(ACCIONES_CATALOGO),
    producto: z
      .object({
        codigo: textoCorto(80),
        modelo: textoCorto(100),
        madera: textoCorto(80),
        /** Un ancho que el producto cubre, en metros. */
        ancho: z.number().nullable().optional(),
        /** Alto o largo, en metros. */
        alto: z.number().nullable().optional(),
        medida: textoCorto(60),
      })
      .strict()
      .nullable()
      .optional(),
    /** Costo de fábrica nuevo de una unidad, tal como está escrito. */
    costo: precioSchema.nullable().optional(),
    /** Precio de venta nuevo de una unidad, tal como está escrito. */
    venta: precioSchema.nullable().optional(),
    /** Quitar el precio de venta fijo: vuelve a la ganancia de su categoría. */
    quitarVenta: z.boolean().optional(),
    /**
     * Porcentaje tal como está escrito: en editar_producto, la ganancia con que se vende; en duplicar_modelo, cuánto
     * más caro (positivo) o más barato (negativo) es el modelo nuevo.
     */
    porcentaje: z.number().nullable().optional(),
    /** duplicar_modelo y renombrar_modelo: el modelo que existe. */
    modelo: textoCorto(100),
    /** duplicar_modelo y renombrar_modelo: el nombre nuevo. */
    nombre: textoCorto(100),
    /** duplicar_modelo: solo estas maderas; omitido, todas. */
    maderas: z.array(z.string().max(80)).max(30).nullable().optional(),
  })
  .strict();
/**
 * Clientes frecuentes (el registro de la pantalla Clientes), pedidos por chat: «guarda este cliente», «registra a
 * Constructora Sur, RUT…», «cambia el teléfono de Juan Pérez a…», «borra el cliente…», «¿cuál es el correo de…?».
 * `cliente` identifica uno ya registrado; `datos`, lo que se guarda, tal como está escrito.
 */
export const clienteRegistroSchema = z
  .object({
    accion: z.enum(['registrar', 'editar', 'eliminar', 'consultar']),
    cliente: z.object({ nombre: textoCorto(300), rut: textoCorto(30) }).strict().nullable().optional(),
    datos: z
      .object({
        nombre: textoCorto(300),
        rut: textoCorto(30),
        giro: textoCorto(300),
        telefono: textoCorto(60),
        direccion: textoCorto(300),
        comuna: textoCorto(120),
        correo: textoCorto(300),
        notas: textoCorto(1000),
      })
      .strict()
      .nullable()
      .optional(),
    /** registrar: el cliente de la cotización abierta («guarda este cliente»). */
    desdeCotizacion: z.boolean().optional(),
  })
  .strict();
/**
 * Consulta de Despachos por chat: «¿qué despachos están atrasados?», «los pedidos de Santiago sin guía», «descarga en
 * Excel los despachados en noviembre». Filtros como los de la pantalla; `exportar` entrega el Excel en vez de la lista.
 */
export const despachosSchema = z
  .object({
    q: textoCorto(200),
    etapa: z.array(z.enum(['produccion', 'lista', 'despachada', 'completada'])).max(4).nullable().optional(),
    fabrica: fabricaSchema.optional(),
    transportista: textoCorto(120),
    /** Fechas AAAA-MM-DD. */
    desde: textoCorto(10),
    hasta: textoCorto(10),
    atrasados: z.boolean().optional(),
    sinGuia: z.boolean().optional(),
    porFacturar: z.boolean().optional(),
    completados: z.boolean().optional(),
    exportar: z.boolean().optional(),
  })
  .strict();
/**
 * Consulta de Ajustes por chat, solo lectura: «¿qué margen tienen las puertas de lenga?», «¿cuánto es el IVA?»,
 * «¿qué descuento por cantidad hay?», «¿cuál es el plazo de entrega?». El servidor responde con los valores guardados.
 */
export const ajustesSchema = z
  .object({
    tema: z.enum(['ganancias', 'iva', 'descuentos', 'vigencia', 'empresa', 'transportistas', 'todo']),
    /** ganancias: la categoría como la dice la persona («puertas de lenga», «marcos finger»). */
    categoria: textoCorto(120),
    /** ganancias de un producto: modelo y madera como los dice la persona. */
    producto: z.object({ modelo: textoCorto(100), madera: textoCorto(80) }).strict().nullable().optional(),
  })
  .strict();
export const salidaSchema = z.discriminatedUnion('name', [
  z.object({ name: z.literal('actualizar_cotizacion'), input: actualizarSchema }).strict(),
  z.object({ name: z.literal('modificar_cotizacion'), input: modificarSchema }).strict(),
  z.object({ name: z.literal('aprobar_cotizacion'), input: aprobarSchema }).strict(),
  z.object({ name: z.literal('asignar_fabricas'), input: asignarFabricasSchema }).strict(),
  z.object({ name: z.literal('cambiar_numero'), input: cambiarNumeroSchema }).strict(),
  z.object({ name: z.literal('crear_producto'), input: crearProductoSchema }).strict(),
  z.object({ name: z.literal('gestionar_operacion'), input: operacionSchema }).strict(),
  z.object({ name: z.literal('gestionar_cotizacion'), input: cotizacionSchema }).strict(),
  z.object({ name: z.literal('gestionar_catalogo'), input: catalogoSchema }).strict(),
  z.object({ name: z.literal('gestionar_cliente'), input: clienteRegistroSchema }).strict(),
  z.object({ name: z.literal('consultar_despachos'), input: despachosSchema }).strict(),
  z.object({ name: z.literal('consultar_ajustes'), input: ajustesSchema }).strict(),
  z.object({ name: z.literal('responder'), input: responderSchema }).strict(),
]);
