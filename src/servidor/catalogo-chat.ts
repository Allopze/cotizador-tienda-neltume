import type { z } from 'zod';
import type { catalogoSchema } from '../asistente/esquemas';
import { montoEscrito, porcentajeEscrito } from '../asistente/montos';
import { normalizarMedida } from '../catalogo/resolver';
import type { Producto } from '../catalogo/tipos';
import { metrosTexto } from '../catalogo/escalones';
import { precioEnRango, RANGO_MARGEN, rangoPrecio } from '../negocio/limites';
import { pesos, porcentaje, precioCatalogo, precioConMargen } from '../negocio/precios';
import type { AccionPropuesta, ResultadoOperacionChat } from './operacion-chat';
import type { AltaProductosChat } from './producto-chat';

// Cambios del catálogo pedidos en el chat general (`gestionar_catalogo`): el costo o el precio de venta de un producto,
// borrarlo o restaurarlo, duplicar o renombrar un modelo. La IA dice el producto como lo nombró la persona; aquí se
// busca en el catálogo (si hay varios, se pregunta cuál), se comprueban las cifras escritas y se arma la petición de
// /api/catalogo, que la persona confirma. Los permisos son los de la pantalla del catálogo.

type EntradaCatalogo = z.infer<typeof catalogoSchema>;

/** Nombre comparable: sin tildes, espacios ni signos («Coz Coz» y «COZCOZ» son el mismo). */
const mismo = (a: string, b: string) => {
  const n = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9Ñ]/g, '');
  return n(a) === n(b);
};
const sinTildesMinus = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
/** Un nombre nuevo tiene que estar escrito en la conversación (sin `textos`, un doble de prueba, se acepta). */
const escrito = (valor: string, textos: string[] | null) =>
  !textos || textos.some((t) => sinTildesMinus(t).includes(sinTildesMinus(valor.trim())));
const nombre = (p: Producto) => `${p.descripcion} (${p.codigo})`;
const medidaDe = (p: Producto) =>
  p.anchoMin !== null && p.anchoMax !== null
    ? `${metrosTexto(p.anchoMin)}${p.anchoMax !== p.anchoMin ? `–${metrosTexto(p.anchoMax)}` : ''} × ${metrosTexto(p.largo)} m`
    : `${p.medida} de ${metrosTexto(p.largo)} m`;

/** Los productos que calzan con lo que dijo la persona; vacío si no dijo nada que lo identifique. */
export function buscar(productos: Producto[], p: NonNullable<EntradaCatalogo['producto']>): Producto[] {
  if (!p.codigo && !p.modelo) return [];
  return productos.filter(
    (x) =>
      (!p.codigo || mismo(x.codigo, p.codigo)) &&
      (!p.modelo || mismo(x.modelo, p.modelo)) &&
      (!p.madera || mismo(x.madera, p.madera)) &&
      (p.ancho == null || x.anchoMin === null || x.anchoMax === null || (x.anchoMin - 1e-6 <= p.ancho && p.ancho <= x.anchoMax + 1e-6)) &&
      (p.alto == null ||
        Math.abs(x.largo - p.alto) < 0.005 ||
        (x.altoMin != null && x.altoMax != null && x.altoMin - 1e-6 <= p.alto && p.alto <= x.altoMax + 1e-6)) &&
      (!p.medida || normalizarMedida(x.medida) === normalizarMedida(p.medida)),
  );
}

/** El único producto que calza, o el texto para preguntar cuál. */
function unico(productos: Producto[], p: EntradaCatalogo['producto'], donde = 'en el catálogo'): Producto | string {
  if (!p || (!p.codigo && !p.modelo)) return '¿Qué producto? Dime el modelo, la madera y la medida, o su código.';
  const encontrados = buscar(productos, p);
  if (!encontrados.length) return `No encontré ese producto ${donde}. Revisa el modelo, la madera y la medida, o dime su código.`;
  if (encontrados.length === 1) return encontrados[0];
  const lista = encontrados
    .slice(0, 6)
    .map((x) => `${x.codigo}: ${x.madera} ${medidaDe(x)}`)
    .join('; ');
  return `Hay ${encontrados.length} productos que calzan: ${lista}${encontrados.length > 6 ? '…' : ''}. ¿Cuál? Dime la madera y la medida, o el código.`;
}

/**
 * `gestionar_catalogo` del chat. `textos`: el mensaje y lo que escribió la persona en el historial reciente (null en
 * un doble de prueba); cada monto, porcentaje y nombre nuevo tiene que estar escrito ahí. `admin`: los permisos de la
 * pantalla (editar, duplicar y renombrar son de cuentas administradoras).
 */
export function proponerCatalogoPorChat(
  alta: AltaProductosChat | undefined,
  entrada: EntradaCatalogo,
  textos: string[] | null,
  admin: boolean,
): ResultadoOperacionChat {
  const cat = alta?.catalogo;
  if (!alta || !cat) return { texto: 'Desde aquí no puedo cambiar el catálogo. Usa la pantalla Catálogo.' };
  const soloAdmin = (que: string) => ({ texto: `${que} es de cuentas administradoras del catálogo.` });
  const proponer = (p: Omit<AccionPropuesta, 'destino'>, ...avisos: string[]): ResultadoOperacionChat => ({
    texto: [`${p.mensaje} Confírmalo para guardarlo.`, ...avisos].join('\n\n'),
    propuesta: { ...p, destino: 'catalogo' },
  });
  const reglas = alta.reglas();
  const porcentajeDicho = (): number | null | string => {
    if (entrada.porcentaje == null) return null;
    const escritoPct = porcentajeEscrito(Math.abs(entrada.porcentaje), textos);
    if (escritoPct === null) return 'No encontré escrito el porcentaje. Escríbelo, por ejemplo «10 %».';
    return Math.sign(entrada.porcentaje) * escritoPct;
  };

  switch (entrada.accion) {
    case 'editar_producto': {
      if (!admin) return soloAdmin('Cambiar productos del catálogo');
      const p = unico(cat.productos(), entrada.producto);
      if (typeof p === 'string') return { texto: p };
      const aNeto = (valor: number, incluido: boolean, decimales: boolean) => {
        const neto = incluido ? valor / (1 + reglas.iva) : valor;
        return decimales ? Math.round(neto * 10000) / 10000 : Math.round(neto);
      };
      let costo = p.precioNeto;
      const cambios: { precioNeto?: number; precioVenta?: number | null } = {};
      if (entrada.costo?.valor != null) {
        const leido = montoEscrito(entrada.costo.valor, textos);
        if (!leido.ok) return { texto: 'No encontré escrito el costo nuevo. Escríbelo, por ejemplo «ahora cuesta $105.000 + IVA».' };
        costo = cambios.precioNeto = aNeto(leido.valor, entrada.costo.iva === 'incluido', true);
      }
      if (entrada.venta?.valor != null) {
        const leido = montoEscrito(entrada.venta.valor, textos);
        if (!leido.ok) return { texto: 'No encontré escrito el precio de venta. Escríbelo, por ejemplo «véndela a $210.000 + IVA».' };
        cambios.precioVenta = aNeto(leido.valor, entrada.venta.iva === 'incluido', false);
      } else if (entrada.porcentaje != null) {
        const pct = porcentajeDicho();
        if (typeof pct === 'string') return { texto: pct };
        cambios.precioVenta = precioConMargen(costo, pct! / 100);
      } else if (entrada.quitarVenta) cambios.precioVenta = null;
      if (!Object.keys(cambios).length)
        return { texto: `¿Qué cambio en ${nombre(p)}? El costo de fábrica o el precio de venta.` };
      const venta = cambios.precioVenta === undefined ? (p.precioVenta ?? null) : cambios.precioVenta;
      if (venta !== null && !precioEnRango(venta, costo)) {
        const { min, max } = rangoPrecio(costo);
        return {
          texto: `Con un costo de ${pesos(costo)}, el precio de venta debe estar entre ${pesos(Math.ceil(min))} y ${pesos(Math.floor(max))} sin IVA (ganancia de ${RANGO_MARGEN})${cambios.precioVenta === undefined ? `; hoy está fijo en ${pesos(venta)}: cámbialo o pide volver a la ganancia de su categoría` : ''}.`,
        };
      }
      const antes = precioCatalogo(p, reglas);
      const despues = precioCatalogo({ ...p, precioNeto: costo, precioVenta: venta }, reglas);
      const ganancia = (m: number) => porcentaje(Math.round(m * 10000) / 100);
      return proponer({
        accion: { tipo: 'editar', codigo: p.codigo, cambios },
        titulo: '¿Cambiar el producto del catálogo?',
        mensaje: `${nombre(p)}: el cambio vale para todas las cotizaciones que se calculen desde ahora.`,
        detalles: [
          ...(cambios.precioNeto !== undefined
            ? [{ etiqueta: 'Costo de fábrica sin IVA', valor: `${pesos(p.precioNeto)} → ${pesos(costo)}` }]
            : []),
          {
            etiqueta: 'Precio de venta sin IVA',
            valor: `${pesos(antes.precio)} → ${pesos(despues.precio)} (ganancia ${ganancia(despues.margen)}${venta !== null ? ', fijo' : ', de su categoría'})`,
          },
        ],
        aceptar: 'Guardar cambio',
      });
    }
    case 'eliminar_producto': {
      const p = unico(cat.productos(), entrada.producto);
      if (typeof p === 'string') return { texto: p };
      if (!cat.manuales().has(p.codigo))
        return { texto: `${nombre(p)} viene de la planilla: se cambia en la planilla. Solo se eliminan productos agregados a mano.` };
      return proponer({
        accion: { tipo: 'eliminar', codigo: p.codigo },
        titulo: '¿Eliminar el producto del catálogo?',
        mensaje: `${nombre(p)} sale del catálogo y pasa a la papelera; se restaura desde Catálogo.`,
        detalles: [],
        aceptar: 'Eliminar producto',
        peligro: true,
      });
    }
    case 'restaurar_producto': {
      const p = unico(cat.eliminados(), entrada.producto, 'en la papelera del catálogo');
      if (typeof p === 'string') return { texto: p };
      return proponer({
        accion: { tipo: 'restaurar', codigo: p.codigo },
        titulo: '¿Restaurar el producto?',
        mensaje: `${nombre(p)} vuelve al catálogo.`,
        detalles: [],
        aceptar: 'Restaurar producto',
      });
    }
    case 'duplicar_modelo': {
      if (!admin) return soloAdmin('Crear modelos');
      const origen = cat.modelos().find((m) => entrada.modelo && mismo(m, entrada.modelo));
      if (!origen) return { texto: '¿A partir de qué modelo del catálogo? No encontré ese modelo.' };
      const nuevo = entrada.nombre?.trim();
      if (!nuevo || !escrito(nuevo, textos)) return { texto: '¿Cómo se llama el modelo nuevo? Escribe su nombre.' };
      const pct = porcentajeDicho();
      if (typeof pct === 'string') return { texto: pct };
      const factor = 1 + (pct ?? 0) / 100;
      if (factor < 0.5 || factor > 3) return { texto: 'El ajuste de precio debe estar entre −50 % y +200 %.' };
      const maderas = (entrada.maderas ?? []).filter((m) => m.trim() && escrito(m, textos));
      return proponer({
        accion: { tipo: 'duplicar_modelo', origen, nombre: nuevo, factor, ...(maderas.length ? { maderas } : {}) },
        titulo: '¿Crear el modelo?',
        mensaje: `Se crea el modelo ${nuevo.toLocaleUpperCase('es-CL')} con las medidas de ${origen}${maderas.length ? ` en ${maderas.join(', ')}` : ''}.`,
        detalles: [
          {
            etiqueta: 'Costos',
            valor: pct ? `${pct > 0 ? '+' : '−'}${porcentaje(Math.abs(pct))} respecto de ${origen}` : `Iguales a ${origen}`,
          },
        ],
        aceptar: 'Crear modelo',
      });
    }
    case 'renombrar_modelo': {
      if (!admin) return soloAdmin('Renombrar modelos');
      const anterior = cat.modelos().find((m) => entrada.modelo && mismo(m, entrada.modelo));
      if (!anterior) return { texto: '¿Qué modelo quieres renombrar? No lo encontré en el catálogo.' };
      const nuevo = entrada.nombre?.trim();
      if (!nuevo || !escrito(nuevo, textos)) return { texto: '¿Cuál es el nombre nuevo? Escríbelo.' };
      return proponer({
        accion: { tipo: 'renombrar_modelo', anterior, nombre: nuevo },
        titulo: '¿Renombrar el modelo?',
        mensaje: `${anterior} pasa a llamarse ${nuevo.toLocaleUpperCase('es-CL')}.`,
        detalles: [],
        aceptar: 'Renombrar',
      });
    }
  }
}
