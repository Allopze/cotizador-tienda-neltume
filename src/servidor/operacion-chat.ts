import type { z } from 'zod';
import type { operacionSchema } from '../asistente/esquemas';
import { montoEscrito } from '../asistente/montos';
import { type Cotizacion, nombreFabrica, totalPagado } from '../negocio/estado';
import { pesos } from '../negocio/precios';

// Lo que pasa después de aprobar, pedido en el chat general (`gestionar_operacion`): la IA dice qué acción y copia los
// datos tal como están escritos; aquí se comprueba que lo estén, se arma la acción exacta de /api/accion y se describe
// para confirmarla. La interfaz la envía tal cual al confirmar, así que el servidor la valida como cualquier otra.

type EntradaOperacion = z.infer<typeof operacionSchema>;

/**
 * Acción del chat que la persona confirma en la interfaz; al confirmarla se envía `accion` a /api/accion o, con
 * `destino` «catalogo», a /api/catalogo.
 */
export interface ConfirmarAccion {
  /** Cuerpo de la petición: en /api/accion, con el id y la versión de la cotización. */
  accion: { tipo: string; id?: string; actualizada?: string } & Record<string, unknown>;
  /**
   * Adónde va: sin indicar, /api/accion; «catalogo», /api/catalogo; «clientes», /api/clientes con `metodo` (y sin el
   * campo `tipo`, que esa ruta no recibe).
   */
  destino?: 'catalogo' | 'clientes';
  metodo?: 'POST' | 'PATCH' | 'DELETE';
  titulo: string;
  mensaje: string;
  detalles: { etiqueta: string; valor: string }[];
  aceptar: string;
  /** Deshace algo registrado (anular un pago, retroceder, rechazar): la interfaz lo destaca. */
  peligro?: boolean;
}
/**
 * La acción sin id ni versión: se completan con los de la cotización ya guardada con el mensaje. `sinVersion`: la
 * acción no lleva versión (duplicar).
 */
export type AccionPropuesta = Omit<ConfirmarAccion, 'accion'> & {
  accion: { tipo: string } & Record<string, unknown>;
  sinVersion?: true;
};
export type ResultadoOperacionChat = { texto: string; propuesta?: AccionPropuesta };

const ETIQUETA_PASO: Record<NonNullable<EntradaOperacion['paso']>, string> = {
  iniciar_produccion: 'Iniciar producción',
  produccion_terminada: 'Producción terminada',
  lista_despacho: 'Lista para despacho',
  despachada: 'Despachada',
  completada: 'Completada (recibida por el cliente)',
};
const ETIQUETA_DESPACHO: Record<keyof NonNullable<EntradaOperacion['despacho']>, string> = {
  direccion: 'Dirección de despacho',
  transporte: 'Transporte',
  entregaComprometida: 'Entrega comprometida',
  destino: 'Destino',
  recibeNombre: 'Recibe',
  recibeRut: 'RUT de quien recibe',
  recibeTelefono: 'Celular de quien recibe',
};
const ETIQUETA_RECEPTOR: Record<keyof NonNullable<EntradaOperacion['receptor']>, string> = {
  razonSocial: 'Razón social',
  rut: 'RUT',
  giro: 'Giro',
  direccion: 'Dirección',
  comuna: 'Comuna',
  correo: 'Correo',
};
/** Acciones que exigen la aprobación del cliente; las demás valen también en una emitida. */
const SIN_APROBAR = new Set<EntradaOperacion['accion']>(['comentario', 'estado_comercial']);

const sinTildes = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
/** Comparable: sin tildes ni mayúsculas, y sin los puntos, guiones o espacios dentro de una cifra (RUT, teléfono). */
const comparable = (s: string) =>
  sinTildes(s)
    .replace(/(?<=[\dk+])[.\-\s](?=[\dk])/g, '')
    .replace(/\s+/g, ' ')
    .trim();
/** Un dato copiado de la conversación: tiene que estar escrito ahí (sin `textos`, un doble de prueba, se acepta). */
const escrito = (valor: string, textos: string[] | null) =>
  !textos || textos.some((t) => comparable(t).includes(comparable(valor)));
const fechaValida = (f: string | null | undefined): string | null =>
  f && /^\d{4}-\d{2}-\d{2}$/.test(f) && !Number.isNaN(Date.parse(`${f}T12:00:00Z`)) ? f : null;
const fechaTexto = (f: string) => f.split('-').reverse().join('-');
const mayuscula = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;
const numeroDe = (q: Cotizacion) => (q.numero !== null ? `la cotización N° ${q.numero}` : 'esta cotización');

/**
 * Los datos de texto que están escritos en la conversación; los demás se omiten y se avisan (la IA los completó o
 * los cambió). Vacíos o null no cuentan.
 */
function datosEscritos<K extends string>(
  datos: Partial<Record<K, string | null | undefined>> | null | undefined,
  textos: string[] | null,
  etiquetas: Record<K, string>,
) {
  const dichos: Partial<Record<K, string>> = {};
  const omitidos: string[] = [];
  for (const [campo, valor] of Object.entries(datos ?? {}) as [K, string | null | undefined][]) {
    const limpio = valor?.trim();
    if (!limpio) continue;
    if (escrito(limpio, textos)) dichos[campo] = limpio;
    else omitidos.push(etiquetas[campo].toLowerCase());
  }
  return { dichos, omitidos };
}
const avisoOmitidos = (omitidos: string[]) =>
  omitidos.length ? [`No usé ${omitidos.join(', ')}: no lo encontré escrito así en tu mensaje.`] : [];

/**
 * `gestionar_operacion` del chat. `textos` son el mensaje y lo que escribió la persona en el historial reciente
 * (null en un doble de prueba): todo monto, RUT, teléfono, dirección o número tiene que estar escrito ahí.
 */
export function proponerOperacionPorChat(
  q: Cotizacion,
  entrada: EntradaOperacion,
  textos: string[] | null,
): ResultadoOperacionChat {
  if (!SIN_APROBAR.has(entrada.accion) && q.estado !== 'aprobada')
    return {
      texto:
        q.estado === 'emitida'
          ? `Primero registra la aprobación del cliente; por ejemplo, «se aprobó la N° ${q.numero}».`
          : q.estado === 'borrador'
            ? '¿De qué cotización? Ábrela desde el historial o escribe su número, por ejemplo «registra un pago de $500.000 en la N° 340».'
            : `La cotización N° ${q.numero} está ${q.estado} y ya no admite este cambio.`,
    };
  const fecha = fechaValida(entrada.fecha);
  const texto = entrada.texto?.trim() || null;
  const conMonto = (que: string): { ok: true; monto: number } | { ok: false; texto: string } => {
    if (entrada.monto == null)
      return { ok: false, texto: `¿De cuánto es ${que}? Escribe el monto, por ejemplo «$500.000».` };
    const leido = montoEscrito(entrada.monto, textos);
    if (!leido.ok)
      return {
        ok: false,
        texto: leido.ambiguo
          ? `«${leido.ambiguo}» no es un monto claro en pesos. Escríbelo completo, por ejemplo «$500.000».`
          : `No encontré escrito el monto de ${que}. Escríbelo, por ejemplo «$500.000».`,
      };
    return { ok: true, monto: leido.valor };
  };
  const proponer = (p: AccionPropuesta, ...avisos: string[]): ResultadoOperacionChat => ({
    texto: [`${p.mensaje} Confírmalo para guardarlo.`, ...avisos].join('\n\n'),
    propuesta: p,
  });

  switch (entrada.accion) {
    case 'registrar_pago': {
      const m = conMonto('el pago');
      if (!m.ok) return { texto: m.texto };
      const saldo = q.montos.total - totalPagado(q);
      return proponer({
        accion: { tipo: 'pago', monto: m.monto, ...(fecha ? { fecha } : {}), ...(texto ? { observacion: texto } : {}) },
        titulo: '¿Registrar el pago?',
        mensaje: `Pago de ${pesos(m.monto)} en ${numeroDe(q)}.`,
        detalles: [
          { etiqueta: 'Monto', valor: pesos(m.monto) },
          { etiqueta: 'Fecha', valor: fecha ? fechaTexto(fecha) : 'Hoy' },
          ...(texto ? [{ etiqueta: 'Observación', valor: texto }] : []),
          {
            etiqueta: 'Saldo después del pago',
            valor: m.monto > saldo ? `Supera el saldo pendiente (${pesos(saldo)})` : pesos(saldo - m.monto),
          },
        ],
        aceptar: 'Registrar pago',
      });
    }
    case 'anular_pago': {
      const m = conMonto('el pago que quieres anular');
      if (!m.ok) return { texto: m.texto };
      const candidatos = (q.pagos ?? []).filter(
        (p) => p.monto === m.monto && (!fecha || p.fecha.slice(0, 10) === fecha),
      );
      if (!candidatos.length) return { texto: `No encontré un pago de ${pesos(m.monto)}${fecha ? ` del ${fechaTexto(fecha)}` : ''} en ${numeroDe(q)}.` };
      if (candidatos.length > 1)
        return {
          texto: `Hay ${candidatos.length} pagos de ${pesos(m.monto)} (${candidatos.map((p) => fechaTexto(p.fecha.slice(0, 10))).join(', ')}). Dime la fecha del que quieres anular.`,
        };
      const pago = candidatos[0];
      return proponer({
        accion: { tipo: 'anular_pago', pagoId: pago.id, ...(texto ? { motivo: texto } : {}) },
        titulo: '¿Anular el pago?',
        mensaje: `Se anula el pago de ${pesos(pago.monto)} del ${fechaTexto(pago.fecha.slice(0, 10))} en ${numeroDe(q)}.`,
        detalles: texto ? [{ etiqueta: 'Motivo', valor: texto }] : [],
        aceptar: 'Anular pago',
        peligro: true,
      });
    }
    case 'generar_nota': {
      const fabrica = entrada.fabrica ?? null;
      return proponer({
        accion: { tipo: 'generar_nota', ...(fabrica ? { fabrica } : {}) },
        titulo: '¿Generar la nota de pedido?',
        mensaje: `Se genera la nota de pedido${fabrica ? ` de ${nombreFabrica[fabrica]}` : ''} de ${numeroDe(q)}, con su PDF para la fábrica.`,
        detalles: [],
        aceptar: 'Generar nota de pedido',
      });
    }
    case 'despacho': {
      const { dichos, omitidos } = datosEscritos(entrada.despacho, textos, ETIQUETA_DESPACHO);
      const campos = Object.keys(dichos) as (keyof typeof ETIQUETA_DESPACHO)[];
      if (!campos.length)
        return { texto: ['¿Qué datos del despacho quieres guardar? Por ejemplo, «despacho a Camino a Coñaripe km 4, por Starken».', ...avisoOmitidos(omitidos)].join('\n\n') };
      return proponer(
        {
          accion: { tipo: 'despacho', despacho: dichos },
          titulo: '¿Guardar los datos de despacho?',
          mensaje: `Datos de despacho de ${numeroDe(q)}.`,
          detalles: campos.map((c) => ({ etiqueta: ETIQUETA_DESPACHO[c], valor: dichos[c]! })),
          aceptar: 'Guardar despacho',
        },
        ...avisoOmitidos(omitidos),
      );
    }
    case 'datos_facturacion': {
      const actual = q.facturacion;
      const { dichos, omitidos } = datosEscritos(entrada.receptor, textos, ETIQUETA_RECEPTOR);
      const campos = Object.keys(dichos) as (keyof typeof ETIQUETA_RECEPTOR)[];
      const documento = entrada.documento ?? actual?.documento ?? (campos.length ? 'factura' : null);
      if (!documento)
        return { texto: ['¿Es con boleta o con factura?', ...avisoOmitidos(omitidos)].join('\n\n') };
      // El receptor se guarda completo: lo nuevo se suma a lo que ya tenía. Una boleta no lleva receptor.
      const receptor = documento === 'factura' ? { ...(actual?.receptor ?? {}), ...dichos } : null;
      return proponer(
        {
          accion: { tipo: 'datos_facturacion', documento, ...(receptor ? { receptor } : { receptor: null }) },
          titulo: '¿Guardar los datos de facturación?',
          mensaje: `${documento === 'factura' ? 'Factura' : 'Boleta'} para ${numeroDe(q)}.`,
          detalles: [
            { etiqueta: 'Documento', valor: documento === 'factura' ? 'Factura' : 'Boleta' },
            ...campos.map((c) => ({ etiqueta: ETIQUETA_RECEPTOR[c], valor: dichos[c]! })),
          ],
          aceptar: 'Guardar facturación',
        },
        ...avisoOmitidos(omitidos),
      );
    }
    case 'marcar_facturada': {
      const numero = entrada.numeroDocumento?.trim() || null;
      const numeroDicho = numero && escrito(numero, textos) ? numero : null;
      const documento = entrada.documento ?? q.facturacion?.documento ?? null;
      return proponer(
        {
          accion: {
            tipo: 'facturacion',
            estado: 'facturada',
            ...(documento ? { tipoDocumento: documento } : {}),
            ...(numeroDicho ? { identificadorExterno: numeroDicho } : {}),
            ...(fecha ? { fecha } : {}),
          },
          titulo: '¿Marcar como facturada?',
          mensaje: `${numeroDe(q)[0].toUpperCase()}${numeroDe(q).slice(1)} queda facturada.`,
          detalles: [
            ...(documento ? [{ etiqueta: 'Documento', valor: documento === 'factura' ? 'Factura' : 'Boleta' }] : []),
            ...(numeroDicho ? [{ etiqueta: 'N° de documento', valor: numeroDicho }] : []),
            { etiqueta: 'Fecha', valor: fecha ? fechaTexto(fecha) : 'Hoy' },
          ],
          aceptar: 'Marcar facturada',
        },
        ...avisoOmitidos(numero && !numeroDicho ? ['el número de documento'] : []),
      );
    }
    case 'avanzar_operacion': {
      if (!entrada.paso)
        return { texto: '¿En qué paso va? Por ejemplo, «empezó la producción», «está lista para despachar» o «ya salió, guía 12345».' };
      const fabrica = entrada.fabrica ?? null;
      const despachada = entrada.paso === 'despachada';
      const { dichos, omitidos } = despachada
        ? datosEscritos({ guia: entrada.guia, seguimiento: entrada.seguimiento }, textos, { guia: 'N° de guía', seguimiento: 'N° de seguimiento' })
        : { dichos: {} as { guia?: string; seguimiento?: string }, omitidos: [] as string[] };
      return proponer(
        {
          accion: {
            tipo: 'operacion',
            paso: entrada.paso,
            ...(fabrica ? { fabrica } : {}),
            ...(despachada && fecha ? { fecha } : {}),
            ...dichos,
          },
          titulo: `¿${ETIQUETA_PASO[entrada.paso]}?`,
          mensaje: `${numeroDe(q)[0].toUpperCase()}${numeroDe(q).slice(1)} pasa a «${ETIQUETA_PASO[entrada.paso]}»${fabrica ? ` en ${nombreFabrica[fabrica]}` : ''}.`,
          detalles: [
            ...(despachada ? [{ etiqueta: 'Fecha de salida', valor: fecha ? fechaTexto(fecha) : 'Hoy' }] : []),
            ...(dichos.guia ? [{ etiqueta: 'N° de guía', valor: dichos.guia }] : []),
            ...(dichos.seguimiento ? [{ etiqueta: 'N° de seguimiento', valor: dichos.seguimiento }] : []),
          ],
          aceptar: ETIQUETA_PASO[entrada.paso].replace(/ \(.*\)$/, ''),
        },
        ...avisoOmitidos(omitidos),
      );
    }
    case 'retroceder_operacion':
      if (!texto) return { texto: '¿Por qué vuelve al paso anterior? Escribe el motivo; queda en la actividad.' };
      return proponer({
        accion: { tipo: 'retroceder_operacion', motivo: texto.slice(0, 300) },
        titulo: '¿Volver al paso anterior?',
        mensaje: `${numeroDe(q)[0].toUpperCase()}${numeroDe(q).slice(1)} vuelve al paso anterior.`,
        detalles: [{ etiqueta: 'Motivo', valor: texto.slice(0, 300) }],
        aceptar: 'Volver al paso anterior',
        peligro: true,
      });
    case 'estado_comercial': {
      if (q.estado !== 'emitida')
        return {
          texto:
            q.estado === 'aprobada'
              ? `${mayuscula(numeroDe(q))} ya está aprobada por el cliente: el seguimiento comercial es de una emitida. Si ya no va, anúlala.`
              : 'El seguimiento comercial es de una cotización emitida: emítela primero.',
        };
      if (!entrada.estadoComercial) return { texto: '¿La dejo en seguimiento o como rechazada por el cliente?' };
      const rechazada = entrada.estadoComercial === 'rechazada';
      return proponer({
        accion: { tipo: 'comercial', estado: entrada.estadoComercial },
        titulo: rechazada ? '¿Marcar como rechazada?' : '¿Dejar en seguimiento?',
        mensaje: `${mayuscula(numeroDe(q))} queda ${rechazada ? 'rechazada por el cliente: se anula y ya no se puede modificar' : 'en seguimiento'}.`,
        detalles: [],
        aceptar: rechazada ? 'Marcar rechazada' : 'Dejar en seguimiento',
        peligro: rechazada,
      });
    }
    case 'logistica': {
      const { dichos, omitidos } = datosEscritos(
        { guia: entrada.guia, seguimiento: entrada.seguimiento },
        textos,
        { guia: 'N° de guía', seguimiento: 'N° de seguimiento' },
      );
      if (!fecha && !dichos.guia && !dichos.seguimiento)
        return { texto: ['¿Qué dato del despacho? La fecha programada, el N° de guía o el de seguimiento.', ...avisoOmitidos(omitidos)].join('\n\n') };
      return proponer(
        {
          accion: { tipo: 'logistica_despacho', ...(fecha ? { fechaProgramada: fecha } : {}), ...dichos },
          titulo: '¿Guardar la logística del despacho?',
          mensaje: `Logística del despacho de ${numeroDe(q)}.`,
          detalles: [
            ...(fecha ? [{ etiqueta: 'Fecha programada', valor: fechaTexto(fecha) }] : []),
            ...(dichos.guia ? [{ etiqueta: 'N° de guía', valor: dichos.guia }] : []),
            ...(dichos.seguimiento ? [{ etiqueta: 'N° de seguimiento', valor: dichos.seguimiento }] : []),
          ],
          aceptar: 'Guardar',
        },
        ...avisoOmitidos(omitidos),
      );
    }
    case 'comentario':
      if (!texto) return { texto: '¿Qué quieres anotar? Por ejemplo, «anota que el cliente pide despacho en la mañana».' };
      return proponer({
        accion: { tipo: 'comentario', texto: texto.slice(0, 2000) },
        titulo: '¿Agregar el comentario interno?',
        mensaje: `Comentario interno en ${numeroDe(q)}: «${texto.slice(0, 2000)}».`,
        detalles: [],
        aceptar: 'Agregar comentario',
      });
  }
}
