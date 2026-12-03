import type { z } from 'zod';
import type { clienteRegistroSchema, despachosSchema } from '../asistente/esquemas';
import type { Cotizacion } from '../negocio/estado';
import { nombreFabrica } from '../negocio/estado';
import type { ClienteRegistrado } from '../negocio/cliente-registro';
import { rutCompacto } from '../negocio/cliente';
import {
  etiquetaIndicador,
  type FiltroEtapa,
  type FiltrosDespachos,
  type RespuestaDespachos,
} from '../negocio/despachos';
import type { AccionPropuesta, ResultadoOperacionChat } from './operacion-chat';

// Clientes frecuentes y Despachos, pedidos en el chat general. Los cambios de un cliente se arman como la petición de
// /api/clientes y se confirman (`confirmarAccion` con destino «clientes»); las consultas de Despachos responden en el
// chat o entregan el CSV (`descargar`), sin cambiar nada. Los permisos son los de cada pantalla.

type EntradaCliente = z.infer<typeof clienteRegistroSchema>;
type EntradaDespachos = z.infer<typeof despachosSchema>;

/** Lo que el chat lee de Clientes y Despachos; lo arma la ruta con la base. */
export interface ConsultasChat {
  /** Clientes frecuentes activos. */
  clientes(): ClienteRegistrado[];
  despachos(filtros: FiltrosDespachos): RespuestaDespachos;
}

/** Un archivo que la interfaz descarga: GET `ruta` con `parametros` (el CSV de Despachos). */
export interface Descargar {
  ruta: string;
  parametros: Record<string, string>;
  nombre: string;
}

const sinTildes = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
/** Comparable: sin tildes ni mayúsculas, y sin puntos, guiones o espacios dentro de una cifra (RUT, teléfono). */
const comparable = (s: string) =>
  sinTildes(s)
    .replace(/(?<=[\dk+])[.\-\s](?=[\dk])/g, '')
    .replace(/\s+/g, ' ')
    .trim();
/** Un dato tiene que estar escrito en la conversación (sin `textos`, un doble de prueba, se acepta). */
const escrito = (valor: string, textos: string[] | null) =>
  !textos || textos.some((t) => comparable(t).includes(comparable(valor)));

const ETIQUETA_DATO = {
  nombre: 'Nombre',
  rut: 'RUT',
  giro: 'Giro',
  telefono: 'Teléfono',
  direccion: 'Dirección',
  comuna: 'Comuna',
  correo: 'Correo',
  notas: 'Notas',
} as const;
type CampoDato = keyof typeof ETIQUETA_DATO;

/** Los datos escritos en la conversación; los demás se omiten y se avisan. */
function datosEscritos(datos: EntradaCliente['datos'], textos: string[] | null) {
  const dichos: Partial<Record<CampoDato, string>> = {};
  const omitidos: string[] = [];
  for (const [campo, valor] of Object.entries(datos ?? {}) as [CampoDato, string | null | undefined][]) {
    const limpio = valor?.trim();
    if (!limpio) continue;
    // Las notas son texto libre de la persona dicho con sus palabras: no se exige la frase exacta.
    if (campo === 'notas' || escrito(limpio, textos)) dichos[campo] = limpio;
    else omitidos.push(ETIQUETA_DATO[campo].toLowerCase());
  }
  return { dichos, omitidos };
}
const avisoOmitidos = (omitidos: string[]) =>
  omitidos.length ? [`No usé ${omitidos.join(', ')}: no lo encontré escrito así en tu mensaje.`] : [];

/** El cliente registrado que nombra la persona (por RUT o por nombre), o el texto para preguntar. */
function clienteDe(clientes: ClienteRegistrado[], c: EntradaCliente['cliente']): ClienteRegistrado | string {
  if (!c || (!c.rut && !c.nombre)) return '¿Qué cliente? Dime su nombre o su RUT.';
  if (c.rut) {
    const porRut = clientes.find((x) => rutCompacto(x.rut) === rutCompacto(c.rut!));
    if (porRut) return porRut;
  }
  if (c.nombre) {
    const nombre = comparable(c.nombre);
    const exactos = clientes.filter((x) => comparable(x.nombre) === nombre);
    const parecidos = exactos.length ? exactos : clientes.filter((x) => comparable(x.nombre).includes(nombre));
    if (parecidos.length === 1) return parecidos[0];
    if (parecidos.length > 1)
      return `Hay ${parecidos.length} clientes que calzan: ${parecidos
        .slice(0, 6)
        .map((x) => `${x.nombre}${x.rut ? ` (${x.rut})` : ''}`)
        .join('; ')}. ¿Cuál? Dime su RUT.`;
  }
  return 'No encontré ese cliente entre los registrados. Revisa el nombre o dime su RUT.';
}
const ficha = (x: ClienteRegistrado) =>
  [
    x.nombre,
    x.rut && `RUT ${x.rut}`,
    x.giro && `giro ${x.giro}`,
    x.telefono && `teléfono ${x.telefono}`,
    x.correo && `correo ${x.correo}`,
    [x.direccion, x.comuna].filter(Boolean).join(', ') || null,
  ]
    .filter(Boolean)
    .join(' · ');

/** La entrada completa de /api/clientes de un registrado (editar reemplaza la ficha: se parte de la guardada). */
const entradaDe = (x: ClienteRegistrado) => ({
  nombre: x.nombre,
  rut: x.rut,
  giro: x.giro,
  telefono: x.telefono,
  direccion: x.direccion,
  comuna: x.comuna,
  correo: x.correo,
  notas: x.notas,
  documentoHabitual: x.documentoHabitual,
  receptorFacturacion: x.receptorFacturacion,
});

/**
 * `gestionar_cliente` del chat. `q` es la cotización de la conversación («guarda este cliente»). `textos`: el mensaje
 * y lo que escribió la persona (null en un doble de prueba). `admin`: eliminar es de cuentas administradoras.
 */
export function proponerClientePorChat(
  consultas: ConsultasChat | undefined,
  q: Cotizacion,
  entrada: EntradaCliente,
  textos: string[] | null,
  admin: boolean,
): ResultadoOperacionChat {
  if (!consultas) return { texto: 'Desde aquí no puedo ver los clientes. Usa la pantalla Clientes.' };
  const clientes = consultas.clientes();
  const proponer = (p: Omit<AccionPropuesta, 'destino'> & { metodo: 'POST' | 'PATCH' | 'DELETE' }, ...avisos: string[]): ResultadoOperacionChat => ({
    texto: [`${p.mensaje} Confírmalo para guardarlo.`, ...avisos].join('\n\n'),
    propuesta: { ...p, destino: 'clientes' },
  });
  const detalles = (datos: Partial<Record<CampoDato, string | null>>) =>
    (Object.keys(ETIQUETA_DATO) as CampoDato[])
      .filter((c) => datos[c])
      .map((c) => ({ etiqueta: ETIQUETA_DATO[c], valor: datos[c]! }));

  switch (entrada.accion) {
    case 'consultar': {
      const x = clienteDe(clientes, entrada.cliente);
      return { texto: typeof x === 'string' ? x : `${ficha(x)}.` };
    }
    case 'registrar': {
      const c = q.cliente;
      const { dichos, omitidos } = entrada.desdeCotizacion
        ? {
            // Los datos de la cotización ya los escribió la persona al cotizar.
            dichos: Object.fromEntries(
              (['nombre', 'rut', 'giro', 'telefono', 'direccion', 'comuna'] as const)
                .map((k) => [k, c[k]?.trim() || null])
                .filter(([, v]) => v),
            ) as Partial<Record<CampoDato, string>>,
            omitidos: [] as string[],
          }
        : datosEscritos(entrada.datos, textos);
      if (!dichos.nombre)
        return {
          texto: [
            entrada.desdeCotizacion
              ? 'Esta cotización todavía no tiene el nombre del cliente.'
              : '¿Cómo se llama el cliente? Escribe su nombre y, si los tienes, su RUT, teléfono y dirección.',
            ...avisoOmitidos(omitidos),
          ].join('\n\n'),
        };
      const existente = dichos.rut ? clientes.find((x) => rutCompacto(x.rut) === rutCompacto(dichos.rut!)) : undefined;
      if (existente) return { texto: `Ya está registrado: ${ficha(existente)}. Si quieres cambiar algún dato, dímelo.` };
      return proponer(
        {
          metodo: 'POST',
          accion: { tipo: 'registrar', ...dichos },
          titulo: '¿Registrar el cliente?',
          mensaje: `Se registra ${dichos.nombre} entre los clientes frecuentes.`,
          detalles: detalles(dichos),
          aceptar: 'Registrar cliente',
        },
        ...avisoOmitidos(omitidos),
      );
    }
    case 'editar': {
      const x = clienteDe(clientes, entrada.cliente);
      if (typeof x === 'string') return { texto: x };
      const { dichos, omitidos } = datosEscritos(entrada.datos, textos);
      const cambian = (Object.keys(dichos) as CampoDato[]).filter((k) => dichos[k] !== (x[k] ?? null));
      if (!cambian.length)
        return { texto: [`¿Qué dato de ${x.nombre} cambio?`, ...avisoOmitidos(omitidos)].join('\n\n') };
      return proponer(
        {
          metodo: 'PATCH',
          accion: { tipo: 'editar', id: x.id, actualizado: x.actualizado, ...entradaDe(x), ...dichos },
          titulo: '¿Cambiar los datos del cliente?',
          mensaje: `Datos nuevos de ${x.nombre}.`,
          detalles: cambian.map((k) => ({ etiqueta: ETIQUETA_DATO[k], valor: `${x[k] ?? '—'} → ${dichos[k]}` })),
          aceptar: 'Guardar cambios',
        },
        ...avisoOmitidos(omitidos),
      );
    }
    case 'eliminar': {
      if (!admin) return { texto: 'Eliminar clientes es de cuentas administradoras.' };
      const x = clienteDe(clientes, entrada.cliente);
      if (typeof x === 'string') return { texto: x };
      return proponer({
        metodo: 'DELETE',
        accion: { tipo: 'eliminar', id: x.id, actualizado: x.actualizado },
        titulo: '¿Eliminar el cliente?',
        mensaje: `${x.nombre} sale de los clientes frecuentes; sus cotizaciones no cambian.`,
        detalles: [],
        aceptar: 'Eliminar cliente',
        peligro: true,
      });
    }
  }
}

const ETIQUETA_ETAPA: Record<FiltroEtapa, string> = {
  produccion: 'en producción',
  lista: 'listos para despacho',
  despachada: 'despachados',
  completada: 'completados',
};
const fechaValida = (f: string | null | undefined) =>
  f && /^\d{4}-\d{2}-\d{2}$/.test(f) && !Number.isNaN(Date.parse(`${f}T12:00:00Z`)) ? f : undefined;
const fechaTexto = (f: string) => f.split('-').reverse().join('-');
/** Tope de pedidos que se listan en el chat; los demás se ven en Despachos. */
const MAX_LISTADOS = 10;

/** Los filtros de /api/despachos que dijo la persona. */
function filtrosDe(e: EntradaDespachos): FiltrosDespachos {
  return {
    ...(e.q?.trim() ? { q: e.q.trim() } : {}),
    ...(e.etapa?.length ? { etapa: e.etapa } : {}),
    ...(e.fabrica ? { fabrica: e.fabrica } : {}),
    ...(e.transportista?.trim() ? { transportista: e.transportista.trim() } : {}),
    ...(fechaValida(e.desde) ? { desde: fechaValida(e.desde) } : {}),
    ...(fechaValida(e.hasta) ? { hasta: fechaValida(e.hasta) } : {}),
    ...(e.atrasados ? { atrasados: true } : {}),
    ...(e.sinGuia ? { sinGuia: true } : {}),
    ...(e.porFacturar ? { porFacturar: true } : {}),
    ...(e.completados ? { completados: true } : {}),
  };
}
/** «atrasados, de Santiago, por Starken, entre 01-11-2026 y 30-11-2026». */
function textoFiltros(f: FiltrosDespachos) {
  return [
    f.atrasados && 'atrasados',
    f.sinGuia && 'sin guía',
    f.porFacturar && 'por facturar',
    f.etapa?.map((e) => ETIQUETA_ETAPA[e]).join(' o '),
    f.fabrica && `de ${nombreFabrica[f.fabrica]}`,
    f.transportista && `por ${f.transportista}`,
    f.desde && f.hasta ? `entre ${fechaTexto(f.desde)} y ${fechaTexto(f.hasta)}` : f.desde ? `desde ${fechaTexto(f.desde)}` : f.hasta ? `hasta ${fechaTexto(f.hasta)}` : null,
    f.q && `que coinciden con «${f.q}»`,
  ]
    .filter(Boolean)
    .join(', ');
}

/**
 * `consultar_despachos` del chat: la lista de pedidos (hasta 10) o el CSV. Despachos es de cuentas administradoras,
 * como su pantalla. No muestra montos.
 */
export function consultarDespachosPorChat(
  consultas: ConsultasChat | undefined,
  entrada: EntradaDespachos,
  admin: boolean,
  maxExportacion: number,
): { texto: string; descargar?: Descargar } {
  if (!admin) return { texto: 'Despachos es de cuentas administradoras.' };
  if (!consultas) return { texto: 'Desde aquí no puedo ver Despachos. Usa la pantalla Despachos.' };
  const filtros = filtrosDe(entrada);
  const r = consultas.despachos({ ...filtros, porPagina: MAX_LISTADOS });
  const cuales = textoFiltros(filtros);
  if (!r.total) return { texto: `No hay pedidos${cuales ? ` ${cuales}` : ''}.` };
  const cuantos = `${r.total === 1 ? 'Hay 1 pedido' : `Hay ${r.total} pedidos`}${cuales ? ` ${cuales}` : ''}`;
  if (entrada.exportar) {
    if (r.total > maxExportacion)
      return { texto: `${cuantos}: son más de los que caben en un archivo. Expórtalos por partes desde Despachos.` };
    const parametros = Object.fromEntries(
      Object.entries({ ...filtros, formato: 'csv' }).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : String(v)]),
    );
    return {
      texto: `${cuantos}. Te dejo el CSV.`,
      descargar: { ruta: 'api/despachos', parametros, nombre: 'despachos.csv' },
    };
  }
  const lineas = r.filas.map((f) => {
    const d = f.despacho;
    const salida = d.fechaSalida ? `salió ${fechaTexto(d.fechaSalida)}` : d.fechaProgramada ? `sale ${fechaTexto(d.fechaProgramada)}` : null;
    return `• N° ${f.numero ?? '—'} · ${f.cliente.nombre ?? 'Sin nombre'} · ${f.etapa.etiqueta}${[salida, d.transporte, d.guia && `guía ${d.guia}`, ...f.etapa.indicadores.map((i) => etiquetaIndicador[i].toLowerCase())].filter(Boolean).map((t) => ` · ${t}`).join('')}`;
  });
  return {
    texto: [`${cuantos}:`, ...lineas, ...(r.total > r.filas.length ? [`Y ${r.total - r.filas.length} más: míralos en Despachos.`] : [])].join('\n'),
  };
}
