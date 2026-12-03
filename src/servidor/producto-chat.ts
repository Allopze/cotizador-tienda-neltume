import type { z } from 'zod';
import type { crearProductoSchema } from '../asistente/esquemas';
import { montoEscrito, porcentajeEscrito } from '../asistente/montos';
import type { Producto } from '../catalogo/tipos';
import { MARGEN_MAX, MARGEN_MIN, RANGO_MARGEN } from '../negocio/limites';
import {
  categoriaMargen,
  margenProducto,
  NOMBRES_CATEGORIA_MARGEN,
  pesos,
  porcentaje,
  precioConMargen,
  type ReglasComerciales,
} from '../negocio/precios';
import type { BorradorProducto } from './alta-catalogo';
import { ErrorUsuario } from './errores';

// Alta de un producto del catálogo pedida en el chat general: la IA extrae los datos y las cifras tal como están
// escritas; aquí se comprueba que lo estén, se pasa a neto, se calcula el margen (o el precio de venta) y se deja una
// propuesta pendiente que la persona confirma en la interfaz (`confirmarProducto`), igual que el alta del catálogo.

type EntradaProducto = z.infer<typeof crearProductoSchema>;

/** Lo que el chat necesita del alta del catálogo; lo arma la ruta con la sesión de quien escribe. */
export interface AltaProductosChat {
  /**
   * Deja la propuesta pendiente de confirmar (la misma del alta del catálogo) y la devuelve; lanza un error de
   * usuario con lo que falta o no vale («Para preparar el producto necesito la madera»).
   */
  proponer(datos: BorradorProducto): { id: string; propuesta: Producto; avisos: string[] };
  /** Reglas comerciales vigentes: el IVA para pasar a neto y los márgenes de las categorías. */
  reglas(): Pick<ReglasComerciales, 'ajuste' | 'iva' | 'margenes'>;
  /** Lectura del catálogo para los cambios por chat (`gestionar_catalogo`); sin ella, no se ofrecen. */
  catalogo?: {
    productos(): Producto[];
    /** Códigos de los productos agregados a mano: solo esos se eliminan. */
    manuales(): Set<string>;
    /** Productos manuales en la papelera. */
    eliminados(): Producto[];
    modelos(): string[];
  };
}

/** Propuesta lista para confirmar con `{ tipo: 'confirmar', id }` en /api/catalogo. */
export interface ConfirmarProducto {
  /** Propuesta pendiente del alta del catálogo. */
  id: string;
  producto: Producto;
  /** Precio de venta sin IVA con que se cotizará. */
  precioVenta: number;
  /** Ganancia que deja ese precio (fracción: 1 = 100 %). */
  margen: number;
  /** El precio de venta quedó fijo en el producto (lo escribió la persona o salió de su ganancia). */
  fijo: boolean;
  /** Categoría de ganancia del producto y su margen, para compararlos. */
  categoria: string | null;
  margenCategoria: number;
}

export type ResultadoProductoChat = { texto: string; confirmarProducto?: ConfirmarProducto };

const EJEMPLO =
  'por ejemplo «agrega al catálogo la puerta Lican en lenga de 80 a 85 por 2,00; le cuesta $18.200 + IVA y se vende a $36.400 + IVA»';

/** Monto escrito a neto: «con IVA» se divide por 1 + IVA. El costo conserva cuatro decimales, como el catálogo. */
const aNeto = (valor: number, incluido: boolean, iva: number, decimales: boolean) => {
  if (!incluido) return decimales ? valor : Math.round(valor);
  const neto = valor / (1 + iva);
  return decimales ? Math.round(neto * 10000) / 10000 : Math.round(neto);
};
const textoPorcentaje = (fraccion: number) => porcentaje(Math.round(fraccion * 10000) / 100);

/**
 * `crear_producto` del chat. `textos` son el mensaje y lo que escribió la persona en el historial reciente (null en
 * un doble de prueba, que no inventa cifras): cada cifra comercial tiene que estar escrita ahí.
 */
export function proponerProductoPorChat(
  alta: AltaProductosChat | undefined,
  entrada: EntradaProducto,
  textos: string[] | null,
): ResultadoProductoChat {
  if (!alta) return { texto: 'Desde aquí no puedo agregar productos al catálogo. Usa Catálogo → Agregar.' };
  const reglas = alta.reglas();
  if (!entrada.costo || entrada.costo.valor === null)
    return {
      texto: `¿Cuánto le cobra la fábrica por una unidad? Escribe el costo sin IVA y, si quieres, el precio de venta; ${EJEMPLO}.`,
    };
  const costo = montoEscrito(entrada.costo.valor, textos);
  if (!costo.ok)
    return {
      texto: costo.ambiguo
        ? `«${costo.ambiguo}» no es un monto claro en pesos. Escribe el costo completo, por ejemplo «le cuesta $18.200 + IVA».`
        : 'No encontré escrito el costo de fábrica. Escríbelo en el mensaje, por ejemplo «le cuesta $18.200 + IVA».',
    };
  const avisos: string[] = [];
  const sinIva = (m: { iva: 'neto' | 'incluido' | null }) => m.iva === null;
  const costoNeto = aNeto(costo.valor, entrada.costo.iva === 'incluido', reglas.iva, true);
  let venta: number | null = null;
  if (entrada.venta && entrada.venta.valor !== null) {
    const leido = montoEscrito(entrada.venta.valor, textos);
    if (!leido.ok)
      return {
        texto: leido.ambiguo
          ? `«${leido.ambiguo}» no es un monto claro en pesos. Escribe el precio de venta completo, por ejemplo «se vende a $36.400 + IVA».`
          : 'No encontré escrito el precio de venta. Escríbelo en el mensaje, por ejemplo «se vende a $36.400 + IVA», o déjalo fuera para usar la ganancia de la categoría.',
      };
    venta = aNeto(leido.valor, entrada.venta.iva === 'incluido', reglas.iva, false);
  }
  let margenDicho: number | null = null;
  if (entrada.margen !== null) {
    const escrito = porcentajeEscrito(entrada.margen, textos);
    if (escrito === null)
      return {
        texto: 'No encontré escrita la ganancia. Escríbela en porcentaje, por ejemplo «con 100 % de ganancia», o escribe el precio de venta.',
      };
    margenDicho = escrito / 100;
    if (margenDicho < MARGEN_MIN || margenDicho > MARGEN_MAX)
      return { texto: `La ganancia debe estar entre ${RANGO_MARGEN}.` };
  }
  // Con precio de venta y ganancia a la vez, manda el precio: es lo que se cobra. Si no calzan, se avisa.
  if (venta === null && margenDicho !== null) venta = precioConMargen(costoNeto, margenDicho);
  else if (venta !== null && margenDicho !== null && Math.abs(precioConMargen(costoNeto, margenDicho) - venta) > 1)
    avisos.push(
      `El precio de venta ${pesos(venta)} deja una ganancia de ${textoPorcentaje(venta / costoNeto - 1)}, no de ${textoPorcentaje(margenDicho)}: usé el precio de venta. Si la ganancia es la correcta, escribe solo la ganancia.`,
    );
  if ((entrada.costo && sinIva(entrada.costo)) || (entrada.venta?.valor != null && sinIva(entrada.venta)))
    avisos.push('Tomé los montos como netos (sin IVA) porque no dijiste si incluyen IVA.');

  let propuesta: { id: string; propuesta: Producto; avisos: string[] };
  try {
    propuesta = alta.proponer({
      modelo: entrada.modelo,
      familia: entrada.familia,
      madera: entrada.madera,
      tipo: entrada.tipo,
      medida: entrada.medida,
      anchoMin: entrada.anchoMin,
      anchoMax: entrada.anchoMax,
      largo: entrada.largo,
      precioNeto: costoNeto,
      precioVenta: venta,
    });
  } catch (error) {
    // El alta dice qué falta o qué no vale; se responde en el chat y la persona lo completa en su próximo mensaje.
    if (error instanceof ErrorUsuario) return { texto: error.message };
    throw error;
  }
  const producto = propuesta.propuesta;
  const margenCategoria = margenProducto(producto, reglas);
  const fijo = venta !== null;
  const precioVenta = venta ?? precioConMargen(producto.precioNeto, margenCategoria);
  const margen = precioVenta / producto.precioNeto - 1;
  const categoria = reglas.margenes ? NOMBRES_CATEGORIA_MARGEN[categoriaMargen(producto)] : null;
  const ganancia = fijo
    ? `ganancia de ${textoPorcentaje(margen)}${categoria ? `; la categoría ${categoria} usa ${textoPorcentaje(margenCategoria)}` : ''}`
    : `ganancia de ${textoPorcentaje(margen)}${categoria ? `, la de la categoría ${categoria}` : ''}`;
  const texto = [
    `Producto nuevo para el catálogo: ${producto.descripcion}.`,
    `Costo de fábrica: ${pesos(producto.precioNeto)} sin IVA. Precio de venta: ${pesos(precioVenta)} sin IVA (${ganancia}).`,
    ...avisos,
    ...propuesta.avisos,
    '¿Lo agrego al catálogo? Queda disponible para todas las cotizaciones.',
  ].join('\n\n');
  return {
    texto,
    confirmarProducto: { id: propuesta.id, producto, precioVenta, margen, fijo, categoria, margenCategoria },
  };
}
