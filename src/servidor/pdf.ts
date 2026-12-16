import { chromium, type Browser, type Page } from 'playwright';
import { constants } from 'node:fs';
import type Database from 'better-sqlite3';
import { access, copyFile, chmod, link, mkdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { etiquetaDescuento } from '../negocio/descuento-cantidad';
import type { Cotizacion, Despacho, Fabrica } from '../negocio/estado';
import { CODIGO_FLETE, cantidadFlete, descripcionFlete, nombreFabrica, sinTransportista, unitarioFlete } from '../negocio/estado';
import { exigeReceptor, filasReceptor } from '../negocio/receptor';
import type { Linea, Montos } from '../negocio/precios';
import {
  ahorroLinea,
  conDescuentoItem,
  descripcionLinea,
  pesos,
  porcentaje,
  porcentajeIva,
  precioConDescuento,
  REGLAS,
  resumenDescuentosItems,
  textoDescuentoItem,
  type ReglasComerciales,
} from '../negocio/precios';
import { fechaChilena, fechaHoraChile } from '../negocio/vigencia';
import { dimensionesEnMilimetros, sufijoTipoMedida } from '../negocio/medidas';
import { medidaReferencia, metrosTexto } from '../catalogo/escalones';
import { ARCHIVO_REFERENCIA, CODIGO_PERSONALIZADO, esImagen, esLibre } from '../negocio/personalizados';
import { chromiumPath } from './chromium';
import { carpetaReferencias } from './archivos-referencia';
import { datosEmpresa } from './empresa';
import { abrirBaseDatos } from './base-datos';
import { ErrorPdf, registrarError } from './errores';
import {
  ESTILOS_COTIZACION,
  etiquetaIva,
  etiquetaSubtotal,
  tablaCotizacion,
  trasTabla,
  valoresNetos,
  type FilaCotizacion,
  type FilaTablaCotizacion,
} from './pdf-cotizacion-tabla';
import { normalizarSeparadores, type Separador } from '../negocio/separadores';

/** Recursos de los PDF: las fuentes y los dibujos que usaban los documentos anteriores (ver `inyectarRecursos`). */
const RECURSOS = join(/* turbopackIgnore: true */ process.cwd(), 'src/servidor/pdf-recursos');

/** Plazo total para lanzar Chromium, cargar la plantilla e imprimir. */
const PLAZO_PDF_MS = 30_000;

const esc = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

const UNIDAD_ESCUADRIA: Partial<Record<Linea['producto']['familia'], string>> = {
  MARCO: 'pulg.',
  PIEZAS_T: 'pulg.',
  MOLDURA: 'cm',
};

/** Escuadría legible: «2X4» → «2x4 pulg.» según la familia. */
function escuadria(medida: string, familia: Linea['producto']['familia']) {
  if (!/^\d+(,\d+)?X\d+(,\d+)?$/i.test(medida)) return medida;
  const unidad = UNIDAD_ESCUADRIA[familia];
  return `${medida.toLowerCase()}${unidad ? ` ${unidad}` : ''}`;
}

/** Medida exacta pedida, que la fábrica necesita aunque el producto cubra un rango. */
const EXCLUSIONES: [string, RegExp][] = [
  ['instalación', /\binstala/],
  ['pintura', /\bpintur|\bpintad/],
  ['barniz', /\bbarniz/],
  ['protecciones metálicas', /\bprotecci/],
  ['vidrios', /\bvidri/],
  ['estructura para correderas', /\bcorreder/],
];
/** «No incluye»: las exclusiones habituales, menos las que alguna línea de la cotización sí trae. */
export function textoNoIncluye(lineas: Linea[]) {
  const contenido = lineas
    .map((l) => [l.producto.modelo, l.producto.descripcion, l.descripcionDocumento, l.observaciones].filter(Boolean).join(' '))
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const excluidas = EXCLUSIONES.filter(([, patron]) => !patron.test(contenido)).map(([nombre]) => nombre);
  const lista = excluidas.length
    ? `No se considera: ${excluidas.length > 1 ? `${excluidas.slice(0, -1).join(', ')} ni ${excluidas.at(-1)}` : excluidas[0]}. `
    : '';
  return `${lista[0]?.toUpperCase() ?? ''}${lista.slice(1)}No se consideran elementos no indicados en la cotización.`;
}

const metrosCliente = (m: number) => m.toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
/** La medida de una línea como la lee el cliente («0,85 × 2,20 m»; «2x4 · 3,00 m»), sin hoja ni vano. */
export function medidaParaCliente(l: Linea): string | null {
  if (l.producto.familia === 'PUERTA') {
    if (l.anchoSolicitado == null || l.altoSolicitado == null) return null;
    return `${metrosCliente(l.anchoSolicitado)} × ${metrosCliente(l.altoSolicitado)} m`;
  }
  const seccion = escuadria(l.medidaSolicitada ?? l.producto.medida ?? '', l.producto.familia);
  const partes = [seccion || null, l.altoSolicitado != null ? `${metrosCliente(l.altoSolicitado)} m` : null].filter(Boolean);
  return partes.length ? partes.join(' · ') : null;
}

export function medidaPedida(l: Linea): string | null {
  if (l.producto.familia === 'PUERTA') {
    return dimensionesEnMilimetros(l.anchoSolicitado, l.altoSolicitado, l.tipoMedida);
  }
  // Un especial fuera del catálogo puede tener ancho escrito (un marco o una moldura a medida). Sin imprimirlo, la
  // medida salía como «× 2,10 m», sin el dato que dio el cliente (auditoría BUG-005).
  const seccion = escuadria(l.medidaSolicitada ?? l.producto.medida ?? '', l.producto.familia);
  const partes = [
    seccion || null,
    l.anchoSolicitado === null ? null : `${metrosTexto(l.anchoSolicitado)} m`,
    l.altoSolicitado === null ? null : `${metrosTexto(l.altoSolicitado)} m`,
  ].filter((p): p is string => !!p);
  return partes.length ? `${partes.join(' × ')}${sufijoTipoMedida(l.tipoMedida)}` : null;
}

const MINUSCULAS = new Set(['a', 'de', 'del', 'y', 'kit']);
const UNIDADES: Record<string, string> = { mt: 'm', mts: 'm', cm: 'cm', pulg: 'pulg.' };

/**
 * Las descripciones de la planilla vienen en mayúsculas; en el documento se leen mejor con mayúscula
 * inicial y unidades normalizadas. Las escritas a mano (con minúsculas) se respetan tal cual.
 */
export function descripcionLegible(texto: string) {
  if (/\p{Ll}/u.test(texto)) return texto;
  return texto
    .toLowerCase()
    .split(/\s+/)
    .map((p, i) => {
      if (p === 'x') return '×';
      if (UNIDADES[p]) return UNIDADES[p];
      if (/^\d/.test(p) || (i > 0 && MINUSCULAS.has(p))) return p;
      return p.charAt(0).toUpperCase() + p.slice(1);
    })
    .join(' ');
}

/**
 * Texto con que los documentos y el pedido a la fábrica nombran una línea. Lo escrito a mano (la descripción del
 * documento, el nombre de un especial o de un ítem libre) va tal cual, aunque esté en mayúsculas; solo se normaliza
 * lo que viene de la planilla (auditoría BUG-039).
 */
export function descripcionImpresa(l: Linea) {
  const texto = descripcionLinea(l);
  const aMano = !!l.descripcionDocumento || l.producto.codigo === CODIGO_PERSONALIZADO || l.producto.familia === 'OTRO';
  return aMano ? texto : descripcionLegible(texto);
}

export interface DocumentoPdf {
  tipo: 'cotizacion' | 'nota';
  numero: number;
  /** Solo nota: fábrica de destino; falta en las generadas antes de separar las fábricas. */
  fabrica?: Fabrica;
  montos: Montos;
  fecha: string;
  /** Solo cotización: último día de validez YYYY-MM-DD. */
  vence?: string | null;
  /** Cotización: quien emite. Nota: quien aprueba. */
  autor?: string | null;
  despacho?: Despacho | null;
  reglas?: ReglasComerciales;
  observaciones?: string | null;
  /** Solo nota: las otras notas de la misma cotización (una por fábrica), para que cada fábrica sepa de la otra. */
  otrasNotas?: { fabrica?: Fabrica; numero: number; items: number }[];
  /** Documento anulado: se imprime con una marca visible y la fecha y el motivo de la anulación. */
  anulada?: { fecha: string | null; motivo: string | null; por: string | null } | null;
  /**
   * Solo nota: la orden de trabajo que recibe la fábrica por la integración. Las mismas líneas, medidas, imágenes del cliente
   * y observaciones que la nota, sin precios, totales ni descuentos: el HTML no los trae, no solo los oculta.
   */
  produccion?: boolean;
}

/**
 * Filas de un documento en el orden del pedido. En la nota, además de sus líneas valorizadas, los pedidos especiales
 * de su fábrica sin costo de fábrica (`definida: false`): van «Por definir», en su lugar del pedido, y no suman. Solo
 * los de su fábrica: los de la otra van en su propia nota (uno sin fábrica es de una nota anterior a separarlas).
 */
export function filasDocumento(q: Pick<Cotizacion, 'montos' | 'solicitudes'>, doc: Pick<DocumentoPdf, 'tipo' | 'montos' | 'fabrica'>) {
  const porDefinir =
    doc.tipo === 'nota'
      ? q.montos.lineas.filter(
          (l) =>
            l.indice != null &&
            !!q.solicitudes[l.indice]?.personalizado &&
            // Un ítem libre no va a ninguna fábrica: nunca aparece en una nota.
            !esLibre(q.solicitudes[l.indice]) &&
            (!doc.fabrica || (q.solicitudes[l.indice].fabrica ?? doc.fabrica) === doc.fabrica) &&
            !doc.montos.lineas.some((m) => m.indice === l.indice),
        )
      : [];
  return [
    ...doc.montos.lineas.map((l) => ({ l, definida: true })),
    ...porDefinir.map((l) => ({ l, definida: false })),
  ].sort((a, b) => (a.l.indice ?? 0) - (b.l.indice ?? 0));
}

/**
 * Filas de la cotización con sus separadores intercalados (espacios, títulos y líneas que dejó la persona). Cada
 * separador va antes de la primera línea cuyo ítem queda bajo él; los que van al final, antes del flete. Solo la
 * cotización los imprime: la nota de pedido y la orden de trabajo son de la fábrica y conservan su formato (§8).
 */
export function conSeparadores(
  lineas: { indice: number | null; fila: FilaCotizacion }[],
  q: Pick<Cotizacion, 'solicitudes' | 'separadores'>,
): FilaTablaCotizacion[] {
  const separadores = normalizarSeparadores(q.separadores, q.solicitudes.length);
  const impreso = (s: Separador): FilaTablaCotizacion =>
    s.tipo === 'titulo' && s.texto ? { separador: 'titulo', titulo: esc(s.texto) } : { separador: s.tipo === 'linea' ? 'linea' : 'espacio' };
  const resultado: FilaTablaCotizacion[] = [];
  let k = 0;
  // Sin índice (un registro antiguo), la línea vale por su lugar en la tabla.
  for (const [n, { indice, fila }] of lineas.entries()) {
    while (k < separadores.length && separadores[k].posicion <= (indice ?? n)) resultado.push(impreso(separadores[k++]));
    resultado.push(fila);
  }
  while (k < separadores.length) resultado.push(impreso(separadores[k++]));
  return resultado;
}

/** Referencia de catálogo de una línea, como la imprime la nota: código y medidas del producto base. */
export const referenciaCatalogo = (l: Linea) => `${l.producto.codigo} · ${medidaReferencia(l.producto)}`;

/** Datos de Neltume al pie de cada página, junto al número de página (ver `generarPdf`): también a quién preguntar. */
const datosPie = (empresa: ReturnType<typeof datosEmpresa>) =>
  [empresa.nombre, empresa.rut && `RUT ${empresa.rut}`, empresa.direccion, empresa.telefono && `Tel. ${empresa.telefono}`, empresa.correo, empresa.web]
    .filter(Boolean)
    .join(' · ');

const fechaDocumento = (iso: string) =>
  new Date(iso).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' });
/** «23 de octubre de 2026»: fecha del encabezado. Una fecha sin hora (YYYY-MM-DD) se toma tal cual. */
const fechaLarga = (fecha: string) =>
  new Date(/^\d{4}-\d{2}-\d{2}$/.test(fecha) ? `${fecha}T12:00:00.000Z` : fecha).toLocaleDateString('es-CL', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Santiago',
  });

/**
 * Imágenes que adjuntó la persona a un ítem (fotos o croquis del cliente). Al imprimir, la referencia
 * `neltume-referencia:` se reemplaza por el archivo guardado (ver `generarPdf`). Los documentos no llevan dibujos del
 * catálogo: el producto de catálogo puede ser solo la base del precio de un modelo especial.
 */
const imagenReferencia = (archivo: string) => `<img class="ref" src="neltume-referencia:${archivo}" alt="">`;

export async function plantilla(q: Cotizacion, doc: DocumentoPdf, db: Database.Database = abrirBaseDatos()) {
  const nota = doc.tipo === 'nota';
  const produccion = nota && !!doc.produccion;
  const { numero, montos, fecha } = doc;
  const reglas = doc.reglas ?? q.reglas ?? REGLAS;
  const tipo = produccion ? 'Orden de trabajo' : nota ? 'Nota de pedido' : 'Cotización';
  const c = q.cliente;
  const empresa = datosEmpresa(db);
  // El logo va como referencia: el HTML que se guarda como snapshot de cada documento no repite el SVG en base64.
  const logo = registrarLogo(await logoVigente(db));
  const observaciones = doc.observaciones ?? q.observaciones;
  type Campo = [string, string | null | undefined];
  const datos = (campos: Campo[]) => {
    const conValor = campos.filter(([, v]) => v);
    return conValor.length
      ? `<dl class="datos">${conValor.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`
      : '';
  };
  const parte = (etiqueta: string, titulo: string, campos: Campo[], resto = '') =>
    `<div class="parte"><p class="k">${etiqueta}</p><h2>${esc(titulo)}</h2>${datos(campos)}${resto}</div>`;
  const meta = (campos: Campo[]) =>
    `<dl class="meta">${campos
      .filter(([, v]) => v)
      .map(([k, v]) => `<div><dt class="k">${k}</dt><dd>${esc(v)}</dd></div>`)
      .join('')}</dl>`;
  const transporte = sinTransportista(doc.despacho?.transporte) ? null : doc.despacho!.transporte!.trim();
  // Santiago recibe la nota a nombre de Neltume.co: no ve al cliente final ni las otras notas de la cotización. Solo
  // cambia lo impreso; la cotización, el cliente guardado y el pedido de la integración siguen iguales.
  const paraSantiago = nota && doc.fabrica === 'santiago';

  // Encabezado: el número es lo que se busca; los datos de Neltume van al pie de cada página.
  const fabrica = nota && doc.fabrica ? `<p class="fabrica"><b>Fábrica ${nombreFabrica[doc.fabrica]}</b></p>` : '';
  const cabecera = `<header class="cab"><img alt="Neltume" src="${logo}"><div><p class="tipo">${tipo}</p><h1>N.º ${numero}</h1>${fabrica}${meta(
    nota
      ? [
          ['Fecha', fechaLarga(fecha)],
          // La orden de trabajo lleva el número de su nota de pedido: es el mismo pedido, sin precios.
          ['Nota de pedido', produccion ? `N.º ${numero}` : null],
          ['Cotización', q.numero !== null ? `N.º ${q.numero}` : null],
          // La orden de trabajo no nombra al personal de Neltume: la fábrica no guarda datos personales.
          ['Aprobada por', produccion ? null : doc.autor],
          ['Emitida por', produccion ? null : q.emitidaPor],
        ]
      : [
          ['Fecha', fechaLarga(fecha)],
          ['Válida hasta', doc.vence ? fechaChilena(doc.vence) : null],
          ['Revisión de', q.origen ? `N.º ${q.origen}` : null],
          ['Emitida por', doc.autor],
        ],
  )}</div></header>`;
  // Cada fábrica sabe que la cotización tiene otra nota, y cuál.
  const otras = (doc.otrasNotas ?? []).map(
    (o) => `${o.fabrica ? nombreFabrica[o.fabrica] : 'otra fábrica'}, <b>N.º ${o.numero}</b>, con ${o.items} ítem${o.items === 1 ? '' : 's'}`,
  );
  const avisoOtras = nota && !paraSantiago && otras.length
    ? `<p class="otras">La cotización N.º ${q.numero} tiene ${otras.length + 1} notas de pedido. ${otras.length > 1 ? 'Las otras van' : 'La otra va'} a ${otras.join(' y ')}.</p>`
    : '';
  // A Santiago, sin los datos del cliente final: su RUT o teléfono bajo «Neltume.co» lo identificarían igual.
  const clienteNota = paraSantiago
    ? parte('Cliente', 'Neltume.co', [])
    : parte('Cliente', c.nombre || 'Sin nombre', [
        ['RUT', c.rut],
        ['Giro', c.giro],
        ['Dirección', [c.direccion, c.comuna].filter(Boolean).join(', ')],
        ['Teléfono', c.telefono],
      ]);
  // Quien recibe, justo después de la dirección: solo la nota de Panguipulli. Una nota anterior a pedirlo dice «No
  // informado». La orden de trabajo no lo lleva: la fábrica no guarda datos personales.
  const recibe =
    nota && !produccion && exigeReceptor(doc.fabrica)
      ? `<p class="k recibe">Datos de quien recibe</p>${datos(filasReceptor(doc.despacho))}`
      : '';
  // La orden de trabajo va solo con la obra y el despacho, sin los datos del cliente: la fábrica no los guarda.
  const partes = nota
    ? `<section class="partes${produccion ? ' una' : ''}">${produccion ? '' : clienteNota}${parte(
        'Despacho',
        c.proyecto || doc.despacho?.destino || 'Despacho',
        [['Dirección de despacho', doc.despacho?.direccion]],
        recibe +
          datos([
            ['Transporte', transporte ?? 'Por confirmar'],
            ['Destino', c.proyecto ? doc.despacho?.destino : null],
            ['Entrega', doc.despacho?.entregaComprometida || 'Por comprometer'],
          ]),
      )}</section>`
    : `<section class="partes">${parte('Cliente', c.nombre || 'Sin nombre', [
        ['RUT', c.rut],
        ['Giro', c.giro],
        ['Teléfono', c.telefono],
      ])}${parte('Obra', c.proyecto || c.comuna || 'Sin indicar', [
        ['Dirección', c.direccion],
        ['Comuna', c.proyecto ? c.comuna : null],
        ['Despacho', montos.flete ? 'Incluido en esta cotización' : 'Se cotiza aparte'],
        ['Valores', valoresNetos(reglas.iva)],
      ])}</section>`;

  // Lo que entregó el cliente para el ítem: las imágenes van en las observaciones; los PDF se nombran en la celda.
  const referenciasDe = (l: Linea) => (l.indice === null ? [] : (q.solicitudes[l.indice]?.referencias ?? []));
  // La nota y la orden de trabajo llevan solo el código del producto, para que la fábrica identifique el artículo
  // aunque importe el PDF a mano; un producto fuera de catálogo no tiene código que buscar.
  const codigoFabrica = (l: Linea) =>
    l.producto.codigo !== CODIGO_PERSONALIZADO ? l.producto.codigo : 'Producto personalizado, fuera de catálogo';
  const producto = (l: Linea) => {
    // La cotización no imprime «Medida solicitada» ni hoja o vano (el vano, el hueco del muro, confundía al cliente): el
    // nombre ya lleva la medida pedida. La nota de pedido tampoco, desde dic 2026: también confundía (pedido del
    // cliente). Solo la orden de trabajo la imprime: son datos para fabricar. Con la descripción del catálogo, la medida
    // se repite aparte solo si se indicó hoja o vano. El dato se guarda igual y viaja en la integración.
    const conMedidaSolicitada = produccion;
    const tipoMedidaExplicita = l.tipoMedida === 'hoja' || l.tipoMedida === 'vano';
    const pedida = conMedidaSolicitada && (l.descripcionDocumento || tipoMedidaExplicita) ? medidaPedida(l) : null;
    const tipoTexto = conMedidaSolicitada && tipoMedidaExplicita ? `medida de ${l.tipoMedida}` : null;
    const documentos = referenciasDe(l).filter((r) => !esImagen(r));
    // En la cotización, un especial sin nombre escrito no lleva la medida en el nombre: se imprime aparte, sin hoja ni
    // vano. Sin ella, dos «Ranco vidriada» de 0,85 y 1,00 salían iguales (auditoría 2026-11, N-13). Una línea con
    // nombre escrito a mano no la repite: quien lo escribe pone ahí la medida que vale para el cliente («VANO 1.85X2.10
    // MT, HOJA DE 1.00 MT», «4,5 CM X 12 CM»), y la del sistema la contradecía o la decía en otra unidad («2x5 pulg.»;
    // pedido del cliente, dic 2026).
    const medidaCliente =
      !nota && !l.descripcionDocumento && l.producto.codigo === CODIGO_PERSONALIZADO && l.producto.familia !== 'OTRO'
        ? medidaParaCliente(l)
        : null;
    const detalles = [
      pedida ? `Medida solicitada: ${pedida}` : tipoTexto && `${tipoTexto[0].toUpperCase()}${tipoTexto.slice(1)}`,
      medidaCliente && `Medida: ${medidaCliente}`,
      l.observaciones && `Observación: ${l.observaciones}`,
      documentos.length && `Referencias del cliente: ${documentos.map((r) => r.nombre).join(', ')}`,
    ];
    return `<b>${esc(descripcionImpresa(l))}</b>${detalles.map((d) => (d ? `<span${d.startsWith('Medida') ? ' class="medida"' : ''}>${esc(d)}</span>` : '')).join('')}${
      !produccion && conDescuentoItem(l) && l.descuentoItem
        ? `<span class="descuento-item">Descuento especial ${esc(textoDescuentoItem(l.descuentoItem))}: −${pesos(l.descuentoUnitario!)} c/u · Ahorro ${pesos(ahorroLinea(l))}</span>`
        : ''
    }<span class="cod">${esc(nota ? codigoFabrica(l) : l.producto.codigo)}</span>`;
  };
  // En la cotización, con descuento especial el precio original queda tachado en su propia línea, encima del rebajado: en
  // la misma celda las cifras se tocaban y el cliente podía leer mal la cantidad o el precio (auditoría BUG-015). La nota
  // no lo imprime (ver `filaProducto`). Una cifra de 10 dígitos o más se achica en su celda (auditoría BUG-042).
  const cifra = (texto: string) => (texto.length >= 11 ? `<span class="cifra-media">${texto}</span>` : texto);
  const conOriginal = (l: Linea, original: number, final: number) =>
    conDescuentoItem(l)
      ? `<s class="original">${cifra(pesos(original))}</s><span class="rebajado">${cifra(pesos(final))}</span>`
      : cifra(pesos(final));
  // En la nota, un pedido especial sin costo de fábrica va «Por definir», en su lugar del pedido, y no suma.
  const filas = filasDocumento(q, doc);
  const porDefinir = filas.filter((f) => !f.definida);
  // La nota y la orden de trabajo marcan cada fila con una raya, no con un número: en la fábrica, los maestros leían el
  // «1, 2, 3…» junto al producto como la cantidad de puertas, no la de «Cant.» (pedido de la fábrica, nov 2026). La
  // columna conserva su ancho, así que las anclas que lee la fábrica no se mueven. La cotización tiene su tabla aparte
  // (`tablaCotizacion`).
  const filaProducto = ({ l, definida }: (typeof filas)[number]) => {
    // Con descuento especial, la nota imprime solo el importe vigente: el original tachado, encima, dejaba el vigente fuera
    // de la línea de la cantidad (ancla 8, §8.2). El descuento ya va en la celda del producto.
    const precios = produccion
      ? ''
      : definida
        ? `<td class="r unit">${cifra(pesos(precioConDescuento(l)))}</td><td class="r tot">${cifra(pesos(l.total))}</td>`
        : '<td class="r unit">Por definir</td><td class="r tot">Por definir</td>';
    return `<tr><td class="n">–</td><td class="prod">${producto(l)}</td><td class="r cant">${l.cantidad}</td>${precios}<td class="listo"><i></i></td></tr>`;
  };
  // Las imágenes del cliente van en las observaciones, agrupadas por ítem con su nombre (sin número: ningún documento de
  // la tienda con imágenes numera sus filas): la tabla queda solo con texto y las anclas que lee la fábrica no se
  // mueven. El rótulo no lleva el código: suelto, el lector de la fábrica lo tomaría por un ítem más.
  const imagenesObservaciones = filas
    .flatMap(({ l }) => {
      const imagenes = referenciasDe(l).filter(esImagen);
      return imagenes.length
        ? [`<div class="imagenes-item"><p class="k">${esc(descripcionImpresa(l))}</p><div>${imagenes.map((r) => imagenReferencia(r.archivo)).join('')}</div></div>`]
        : [];
    })
    .join('');
  const conImagenes = imagenesObservaciones ? ' con-imagenes' : '';
  // La cotización tiene su tabla aparte (`tablaCotizacion`): sin número por fila y con el flete como una fila más.
  const tabla = nota
    ? `<table><thead><tr><th class="n"></th><th class="prod">Producto</th><th class="r cant">Cant.</th>${produccion ? '' : '<th class="r unit">Precio fábrica</th><th class="r tot">Total</th>'}<th class="listo">Listo</th></tr></thead><tbody>${filas.map(filaProducto).join('')}</tbody></table>`
    : tablaCotizacion(
        conSeparadores(
          filas.map(({ l }) => ({
            indice: l.indice,
            fila: {
              producto: producto(l),
              cantidad: l.cantidad,
              unitario: conOriginal(l, l.precioUnitario, precioConDescuento(l)),
              total: conOriginal(l, l.cantidad * l.precioUnitario, l.total),
            },
          })),
          q,
        ),
        montos.flete
          ? {
              producto: `<b>${esc(descripcionFlete(q))}</b><span class="cod">${CODIGO_FLETE}</span>`,
              cantidad: cantidadFlete(q),
              unitario: pesos(unitarioFlete(q)),
              total: pesos(montos.flete),
            }
          : null,
      );

  // El flete va como línea del detalle, así que el subtotal lo incluye; el descuento sigue siendo solo de productos.
  // Con descuentos especiales por ítem, primero lo que habría costado sin ellos y cuánto se ahorra.
  const { ahorro, subtotalOriginal } = resumenDescuentosItems(montos);
  const fila = (etiqueta: string, valor: string, clase = '') =>
    // Una cifra de 10 dígitos o más no cabe a la fuente normal: se achica para no recortarse (auditoría BUG-042).
    `<div${clase ? ` class="${clase}"` : ''}><dt>${etiqueta}</dt><dd>${
      /^−?\$[\d.]+$/.test(valor) && valor.length >= 11 ? `<span class="cifra-media">${valor}</span>` : valor
    }</dd></div>`;
  // En la cotización, el subtotal sin descuentos es el neto («Neto»); con descuento, el de antes del descuento (ver
  // `etiquetaSubtotal`). La nota de pedido conserva sus etiquetas: son anclas de lectura de la fábrica (estándar §8.3).
  const conDescuentos = !!ahorro || !!montos.descuento;
  const totales = [
    ...(ahorro
      ? [
          fila('Subtotal original', pesos(subtotalOriginal + montos.flete), 'original'),
          fila('Ahorro desc. especiales', `−${pesos(ahorro)}`, 'ahorro'),
        ]
      : []),
    fila(nota ? 'Neto' : etiquetaSubtotal(conDescuentos), pesos(montos.subtotal + montos.flete)),
    ...(montos.descuento
      ? [
          fila(
            `${etiquetaDescuento({ descuento: q.descuento, descuentoManual: q.descuentoManual, reglas }, { corta: true })} ${porcentaje(montos.descuentoPorcentaje)}${montos.flete ? ' sobre productos' : ''}`,
            `−${pesos(montos.descuento)}`,
          ),
          fila('Neto', pesos(montos.neto)),
        ]
      : []),
    fila(nota ? `IVA ${porcentajeIva(reglas.iva)}` : etiquetaIva(reglas.iva), pesos(montos.iva)),
    fila('Total', pesos(montos.total), 'total'),
  ].join('');
  const valores = nota
    ? 'Valores a precio de fábrica, sin la ganancia de venta.'
    : montos.flete
      ? 'Valores en pesos chilenos. El despacho va en el detalle.'
      : 'Valores en pesos chilenos, puestos en fábrica.';
  // La orden de trabajo no lleva totales.
  const cierreTotales = produccion
    ? '<section class="cierre"><p class="valores">Orden de trabajo sin precios.</p></section>'
    : `<section class="cierre"><p class="valores">${valores}${porDefinir.length ? '<br><br>Las líneas «Por definir» son pedidos especiales sin costo de fábrica: no están en el total.' : ''}</p><dl class="totales">${totales}</dl></section>`;

  const anulacion = doc.anulada
    ? `<div class="anulada-marca" aria-hidden="true">ANULADA</div><p class="anulada-aviso">${nota ? 'NOTA DE PEDIDO ANULADA' : 'COTIZACIÓN ANULADA'}${doc.anulada.fecha ? ` el ${fechaDocumento(doc.anulada.fecha)}` : ''}${doc.anulada.por ? ` por ${esc(doc.anulada.por)}` : ''}${doc.anulada.motivo ? `. Motivo: ${esc(doc.anulada.motivo)}` : ''}. No es válida${nota ? ' para fábrica' : ''}.</p>`
    : '';
  const firma = (rotulo: string) => `<div class="firma">${rotulo}</div>`;
  const validez = doc.vence
    ? `Cotización válida hasta el ${fechaChilena(doc.vence)} (${reglas.vigenciaDiasHabiles} días hábiles).`
    : `Cotización válida por ${reglas.vigenciaDiasHabiles} días hábiles.`;
  const condicion = (titulo: string, texto: string) => `<div><b>${titulo}</b><p>${texto}</p></div>`;
  const condiciones = [
    condicion('Validez', validez),
    // Lo que la cotización sí cobra no se lista como excluido: una línea de instalación o una puerta vidriada
    // contradecían «No incluye: instalación… vidrios» (auditoría 2026-11, N-26).
    condicion('No incluye', textoNoIncluye(montos.lineas)),
    // Con el flete en el detalle, «consultar el despacho» contradiría el documento.
    ...(montos.flete ? [] : [condicion('Despacho', 'Consultar valor despacho.')]),
    ...(empresa.plazoEntrega ? [condicion('Plazo de entrega', esc(empresa.plazoEntrega))] : []),
    ...(empresa.condicionesPago ? [condicion('Pago', esc(empresa.condicionesPago))] : []),
    ...(empresa.datosBancarios ? [condicion('Datos para transferencia', esc(empresa.datosBancarios))] : []),
  ];
  // La cotización cierra con sus observaciones, cómo aceptarla y las condiciones; la nota, con lo que fábrica
  // completa a mano: entrega comprometida, observaciones y recepción.
  const cierre = nota
    ? `<section class="fab${conImagenes}"><h2>Para fábrica</h2><div class="linea"><b>Entrega comprometida</b><span>${esc(doc.despacho?.entregaComprometida)}</span></div><div class="obs"><b>Observaciones</b><div>${observaciones ? esc(observaciones) : ''}${imagenesObservaciones}</div></div>${doc.anulada ? '' : `<div class="firmas">${firma('Aprobado por Neltume')}${firma(`Recibido por fábrica${doc.fabrica ? ` ${nombreFabrica[doc.fabrica]}` : ''}`)}</div>`}</section>`
    : `${observaciones || imagenesObservaciones ? `<section class="observaciones${conImagenes}"><h2>Observaciones</h2>${observaciones ? `<p>${esc(observaciones)}</p>` : ''}${imagenesObservaciones}</section>` : ''}<section class="condiciones"><h2>Condiciones</h2><div class="cond">${condiciones.join('')}</div></section>${
        doc.anulada
          ? ''
          : `<section class="aceptar"><h2>Para aceptar esta cotización</h2><p>Responde este correo${empresa.telefono ? ` o escríbenos al ${esc(empresa.telefono)}` : ''} indicando el N.º ${numero}. Si prefieres, fírmala y envíanos una foto.</p><div class="firmas">${firma('Nombre y RUT')}${firma('Firma')}${firma('Fecha')}</div></section>`
      }`;
  // Datos de Neltume al pie de cada página, junto al número de página (ver `generarPdf`): también a quién preguntar.
  const pie = datosPie(empresa);
  // La cotización lleva sus estilos y la nota de netos bajo la tabla; la nota de pedido y la orden no cambian (§8).
  const bajoTabla = nota ? cierreTotales : trasTabla(reglas.iva, cierreTotales);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="neltume-estilo" content="${ESTILO_DOCUMENTOS}"><meta name="neltume-pie" content="${esc(pie)}"><title>${tipo} N.º ${numero}${nota && doc.fabrica ? ` · ${nombreFabrica[doc.fabrica]}` : ''} · Neltume</title><style>${ESTILOS}${nota ? '' : ESTILOS_COTIZACION}</style></head><body class="${nota ? 'nota' : 'cotizacion'}">${anulacion}${cabecera}${avisoOtras}${partes}${tabla}${bajoTabla}${cierre}</body></html>`;
}

/**
 * Versión del estilo de los documentos (docs/estilo-documentos-v1.md, común con la fábrica). Va en el HTML
 * (`<meta name="neltume-estilo">`): un snapshot sin la marca es anterior al estándar y se reimprime como se emitió, con
 * sus fuentes y su pie de entonces.
 */
const ESTILO_DOCUMENTOS = 1;
const MARCA_ESTILO = /<meta name="neltume-estilo" content="(\d+)">/;
const estiloDe = (html: string) => Number(MARCA_ESTILO.exec(html)?.[1] ?? 0);

/**
 * Estilos de los documentos, los del estándar: Fraunces en el tipo, el número, los títulos y las cifras grandes;
 * Instrument Sans en el texto; JetBrains Mono en los códigos que van solos en su línea. Las fuentes van como referencia
 * `neltume-fuente:` y se incrustan al imprimir: el servidor imprime sin red.
 */
const ESTILOS = `
@font-face{font-family:'Fraunces';src:url(neltume-fuente:fraunces-latin-500-normal.woff) format('woff');font-weight:500}
@font-face{font-family:'Instrument Sans';src:url(neltume-fuente:instrument-sans-latin-400-normal.woff) format('woff');font-weight:400}
@font-face{font-family:'Instrument Sans';src:url(neltume-fuente:instrument-sans-latin-600-normal.woff) format('woff');font-weight:600}
@font-face{font-family:'JetBrains Mono';src:url(neltume-fuente:jetbrains-mono-latin-400-normal.woff) format('woff');font-weight:400}
@page{size:A4;margin:14mm 14mm 17mm}
:root{--ink:#1d2b24;--green:#2d4938;--muted:#58615a;--line:#dcddd3;--soft:#f2f3ec;--calido:#8a5a37;--total:#2d4938;--anulada:#aa1e1e}
*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
/* Sin ligaduras en ningún texto: el atajo «font:» de las reglas siguientes las restablece, por eso va con !important. */
*{font-variant-ligatures:none!important}
body{margin:0;font:400 9.2pt/1.45 'Instrument Sans',Helvetica,Arial,sans-serif;color:var(--ink);font-variant-numeric:tabular-nums;font-feature-settings:'calt' 0;background:#fff}
h1,h2,h3,p,dl,dd{margin:0}b{font-weight:600}
.k{font-size:7.3pt;color:var(--muted)}
.cab{display:grid;grid-template-columns:1fr auto;align-items:end;gap:10mm;padding-bottom:4.5mm;border-bottom:.7pt solid var(--green)}
.cab img{height:17mm;width:auto;display:block}
.cab .tipo{font:500 11pt 'Fraunces',Georgia,serif;color:var(--muted);text-align:right}
.cab h1{font:500 29pt/.92 'Fraunces',Georgia,serif;text-align:right;margin-top:1mm}
.fabrica{text-align:right;margin-top:2.5mm}.fabrica b{background:var(--green);color:#fff;font-size:10pt;padding:1.2mm 3mm}
.meta{display:grid;grid-auto-flow:column;gap:0 8mm;margin-top:3.5mm;justify-content:end;text-align:right}.meta dd{font-weight:600;font-size:8.8pt}
.otras{margin-top:2.5mm;padding:2.4mm 3.5mm;background:var(--soft);font-size:8.2pt}
.partes{display:grid;grid-template-columns:1.15fr 1fr;gap:12mm;padding:4mm 0 3mm}.partes.una{grid-template-columns:1fr}
.parte h2{font:500 15pt/1.1 'Fraunces',Georgia,serif;margin-top:1mm}
.datos{display:grid;grid-template-columns:auto 1fr;gap:.9mm 4mm;margin-top:2.6mm;font-size:9.2pt}.datos dt{color:var(--muted)}
.recibe{margin-top:3.2mm}.recibe+.datos{margin-top:1.2mm}
table{width:100%;border-collapse:collapse;table-layout:fixed}thead{display:table-header-group}
th{font-weight:600;font-size:7.3pt;color:var(--muted);text-align:left;padding:0 0 2mm;border-bottom:.7pt solid var(--ink)}
td{padding:1.3mm 0;border-bottom:.5pt solid var(--line);vertical-align:middle}tr{break-inside:avoid}
.r{text-align:right;white-space:nowrap}.n{width:6mm;color:var(--muted)}td.n{font-size:9.2pt}.cant{width:13mm}td.cant{font-weight:600}.unit{width:27mm}.tot{width:29mm;font-weight:600}
.prod b{display:block;font-size:9.6pt}.prod span{display:block;color:var(--muted);font-size:8.2pt;line-height:1.35}.prod .medida{color:var(--ink);font-weight:600}.prod .cod{font-size:7.3pt;margin-top:.6mm}
/* En la cotización el código va en mono: es un campo de código. En la nota va en gris, en la fuente del texto. */
.cotizacion .prod .cod{font-family:'JetBrains Mono',ui-monospace,Menlo,monospace;font-size:6.8pt}
.prod .descuento-item{color:var(--calido)}s.original{color:var(--muted);font-size:8pt;display:block}
.rebajado{display:block}
/* Un texto largo sin espacios (una URL, un código) no puede achicar la hoja ni sacar columnas (auditoría BUG-018). */
.prod,.prod *,.datos dd,.observaciones p,.cond p{overflow-wrap:anywhere;min-width:0}
/* En la nota, la casilla «Listo» deja menos ancho: los precios se acotan para que el producto no se corte. */
.nota .cant{width:11mm}.nota .unit{width:23mm}.nota .tot{width:24mm}
.prod{padding-left:3mm}
/* Imágenes del cliente en las observaciones, por ítem y con su proporción. Con imágenes el bloque puede seguir en la
   página siguiente; cada ítem con sus imágenes no se parte. */
.observaciones.con-imagenes,.fab.con-imagenes{break-inside:auto}.con-imagenes h2{break-after:avoid}
.imagenes-item{margin-top:2.5mm;break-inside:avoid;white-space:normal}.imagenes-item>div{display:flex;flex-wrap:wrap;gap:2mm;margin-top:1mm}
.ref{display:block;max-width:58mm;max-height:40mm;width:auto;height:auto}.listo{width:11mm;text-align:center}.listo i{display:inline-block;width:4mm;height:4mm;border:.7pt solid var(--ink);vertical-align:middle}
.cierre{display:grid;grid-template-columns:1fr 68mm;gap:12mm;margin-top:3mm;align-items:start;break-inside:avoid}
.valores{font-size:8.2pt;color:var(--muted);max-width:80mm;padding-top:1.2mm}
.totales div{display:flex;justify-content:space-between;gap:4mm;padding:.9mm 0;font-size:9.2pt}.totales dt{color:var(--muted)}
/* El «−» y su monto van juntos: sin esto el signo quedaba en una línea y la cifra en la siguiente (auditoría BUG-038). */
.totales dd{white-space:nowrap}
.cifra-media{font-size:8.2pt}
.totales .original dd{color:var(--muted)}.totales .ahorro dd{color:var(--calido)}
.totales .total{border-top:.7pt solid var(--ink);margin-top:1.5mm;padding-top:2.4mm;align-items:baseline}
.totales .total dt{font:500 12pt 'Fraunces',Georgia,serif;color:var(--ink)}.totales .total dd{font:500 22pt/1 'Fraunces',Georgia,serif;color:var(--total)}
.observaciones,.condiciones{margin-top:3mm;break-inside:avoid}
.observaciones h2,.condiciones h2{font:500 12pt 'Fraunces',Georgia,serif;margin-bottom:1.8mm}.observaciones p{font-size:9.2pt;white-space:pre-line}
.cond{display:grid;grid-template-columns:repeat(3,1fr);gap:0 6mm;font-size:7.9pt}.cond div{padding:2mm 0;border-top:.5pt solid var(--line)}.cond b{display:block}.cond p{color:var(--muted)}
.aceptar{margin-top:3mm;padding:3mm 5mm 3.5mm;background:var(--soft);break-inside:avoid}.aceptar h2{font:500 14pt 'Fraunces',Georgia,serif}.aceptar>p{margin-top:1.2mm;font-size:8.8pt}
.firmas{display:grid;grid-template-columns:repeat(3,1fr);gap:7mm;margin-top:5mm}.fab .firmas{grid-template-columns:1fr 1fr;gap:10mm;margin-top:6mm}
.firma{border-top:.5pt solid var(--ink);padding-top:1.4mm;font-size:7.3pt;color:var(--muted)}
.fab{margin-top:3.5mm;padding:3.5mm 5mm 4mm;background:var(--soft);break-inside:avoid}.fab h2{font:500 14pt 'Fraunces',Georgia,serif}
.linea{display:flex;gap:3mm;align-items:baseline;margin-top:3mm;font-size:9.2pt}.linea b{white-space:nowrap}.linea span{flex:1;border-bottom:.5pt solid var(--muted);min-height:4mm}
.obs{margin-top:3mm;font-size:9.2pt}.obs>div{margin-top:1.2mm;min-height:10mm;border:.5pt solid var(--muted);background:#fff;padding:1.5mm 2mm;white-space:pre-line}
.anulada-marca{position:fixed;top:40%;left:0;right:0;text-align:center;font:600 110px 'Instrument Sans',Helvetica,sans-serif;color:rgba(170,30,30,.16);transform:rotate(-28deg);pointer-events:none;z-index:10}
.anulada-aviso{border:.7pt solid var(--anulada);color:var(--anulada);padding:2.4mm 3.5mm;margin-bottom:3mm;font-weight:600}
`;

const ESTILOS_PRUEBA = `
.prueba-marca{position:fixed;top:44%;left:0;right:0;text-align:center;font:600 120px 'Instrument Sans',Helvetica,sans-serif;color:rgba(45,73,56,.08);transform:rotate(-28deg);pointer-events:none}
.prueba-aviso{margin:5mm 0 1mm;padding:3.2mm 4mm;border:.9pt solid var(--green);background:var(--soft);color:var(--green);font:500 15pt/1.2 'Fraunces',Georgia,serif;text-align:center}
.meta dd.codigo{font:400 8.2pt 'JetBrains Mono',ui-monospace,Menlo,monospace}
.prueba-nota{margin-top:6mm;font-size:9.2pt;color:var(--muted)}
`;

export interface DatosPruebaConexion {
  eventId: string;
  fecha: Date;
  /** Aplicación que envía y la que recibe, como se leen en el PDF. */
  emisor: string;
  destino: string;
}

/**
 * PDF de la prueba de conexión con la fábrica (Ajustes → Conexión con la fábrica): una página con el aspecto de una nota
 * de pedido, con datos inventados y sin precios, y el rótulo que la distingue de un pedido real. Lleva el código corto
 * del evento (los 8 primeros caracteres del `eventId`): la persona lo cruza con lo que ve la otra aplicación. Se imprime
 * con el mismo Chromium que las notas, así que también comprueba que imprimir funciona en este servidor.
 */
export async function plantillaPruebaConexion(
  { eventId, fecha, emisor, destino }: DatosPruebaConexion,
  db: Database.Database = abrirBaseDatos(),
) {
  const logo = registrarLogo(await logoVigente(db));
  const codigo = eventId.slice(0, 8);
  const fila = (n: number, producto: string, cantidad: number) =>
    `<tr><td class="n">${n}</td><td class="prod"><b>${esc(producto)}</b><span>Dato inventado para la prueba · sin precio</span></td><td class="r cant">${cantidad}</td></tr>`;
  const empresa = datosEmpresa(db);
  const pie = datosPie(empresa);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="neltume-estilo" content="${ESTILO_DOCUMENTOS}"><meta name="neltume-pie" content="${esc(pie)}"><title>Prueba de conexión ${esc(codigo)} · Neltume</title><style>${ESTILOS}${ESTILOS_PRUEBA}</style></head><body class="nota"><div class="prueba-marca" aria-hidden="true">PRUEBA</div><header class="cab"><img alt="Neltume" src="${logo}"><div><p class="tipo">Prueba de conexión</p><h1>${esc(codigo)}</h1><dl class="meta"><div><dt class="k">Fecha y hora</dt><dd>${esc(fechaHoraChile(fecha))}</dd></div><div><dt class="k">Código de la prueba</dt><dd class="codigo">${esc(codigo)}</dd></div></dl></div></header><p class="prueba-aviso">PRUEBA DE CONEXIÓN — no es un pedido</p><section class="partes"><div class="parte"><p class="k">Emisor</p><h2>${esc(emisor)}</h2></div><div class="parte"><p class="k">Destino</p><h2>${esc(destino)}</h2></div></section><table><thead><tr><th class="n">N.º</th><th>Producto</th><th class="r cant">Cant.</th></tr></thead><tbody>${fila(1, 'Puerta de ejemplo · 820 × 2000 mm', 2)}${fila(2, 'Marco de ejemplo · 2x4 pulg.', 2)}</tbody></table><p class="prueba-nota">Este documento no es una nota de pedido ni una cotización y no tiene valor comercial: se genera solo para comprobar que la conexión entre la tienda y la fábrica funciona. Los productos, medidas y cantidades son inventados. Si lo ves en la otra aplicación con el mismo código de prueba (${esc(codigo)}), la conexión funciona.</p></body></html>`;
}

/**
 * Logo de los documentos. La plantilla escribe `src="neltume-logo:<sha256>"` en lugar del SVG en base64, y el SVG se
 * inyecta justo antes de imprimir. Así `documentos_snapshot` guarda unos pocos bytes por documento en vez del logo
 * completo (que con un logo administrable puede pesar cientos de KB por cada PDF emitido).
 *
 * Al emitir, la impresión usa exactamente el logo con que se armó la plantilla (lo recuerda este proceso). Al
 * regenerar un PDF desde su snapshot se usa el logo vigente: el guardado en Ajustes en ese momento o, si no hay, el
 * publicado (public/logo-neltume.svg). Si el logo no cambió, el documento regenerado es idéntico al emitido.
 */
const REFERENCIA_LOGO = /src="neltume-logo:([0-9a-f]{64})"/g;
const MAX_LOGOS_RECORDADOS = 16;
const logosRecordados = new Map<string, Buffer>();

/** SVG del logo vigente: el de la configuración del negocio o el publicado. */
async function logoVigente(db: Database.Database = abrirBaseDatos()): Promise<Buffer> {
  const svg = datosEmpresa(db).logoSvg;
  return svg ? Buffer.from(svg, 'utf8') : readFile(join(process.cwd(), 'public/logo-neltume.svg'));
}

/** Referencia `neltume-logo:<sha256>` del logo; el contenido queda en memoria para la impresión inmediata. */
export function referenciaLogo(contenido: Buffer) {
  return `neltume-logo:${createHash('sha256').update(contenido).digest('hex')}`;
}

function registrarLogo(contenido: Buffer) {
  const referencia = referenciaLogo(contenido);
  const hash = referencia.slice('neltume-logo:'.length);
  logosRecordados.delete(hash);
  logosRecordados.set(hash, contenido);
  while (logosRecordados.size > MAX_LOGOS_RECORDADOS) logosRecordados.delete(logosRecordados.keys().next().value!);
  return referencia;
}

/**
 * Reemplaza las referencias al logo por el SVG en base64. Con `logo`, usa ese (el vigente, al regenerar); sin él, el
 * recordado de la plantilla y, si este proceso no lo conoce, el vigente de la base activa.
 */
export async function inyectarLogo(html: string, logo?: Buffer): Promise<string> {
  const hashes = new Set([...html.matchAll(REFERENCIA_LOGO)].map((m) => m[1]));
  if (!hashes.size) return html;
  const contenidos = new Map<string, Buffer>();
  for (const hash of hashes) contenidos.set(hash, logo ?? logosRecordados.get(hash) ?? (await logoVigente()));
  return html.replace(
    REFERENCIA_LOGO,
    (_, hash: string) => `src="data:image/svg+xml;base64,${contenidos.get(hash)!.toString('base64')}"`,
  );
}

/**
 * Quita el logo en base64 de un HTML guardado antes de usar referencias (la limpieza compacta los snapshots
 * antiguos). Devuelve el mismo texto si no hay nada que compactar.
 */
export function compactarLogo(html: string) {
  return html.replace(
    /<img alt="Neltume" src="data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)">/g,
    (_, base64: string) => `<img alt="Neltume" src="${referenciaLogo(Buffer.from(base64, 'base64'))}">`,
  );
}

const RECURSO = /(src|href)="neltume-dibujo:([a-z0-9-]+\.png)"|url\(neltume-fuente:([a-z0-9-]+\.woff2?)\)/g;
const recursosLeidos = new Map<string, string>();
/** Archivo de `pdf-recursos` en base64 (se lee una vez por proceso); null si no está. */
async function recursoBase64(ruta: string) {
  if (!recursosLeidos.has(ruta))
    try {
      recursosLeidos.set(ruta, (await readFile(join(RECURSOS, ruta))).toString('base64'));
    } catch {
      return null;
    }
  return recursosLeidos.get(ruta)!;
}

/**
 * Reemplaza las referencias a las fuentes (`neltume-fuente:`) y a los dibujos de los modelos (`neltume-dibujo:`, que
 * solo traen los snapshots de documentos emitidos antes de quitar los dibujos: se reimprimen como se emitieron) por su
 * contenido en base64, como el logo: el snapshot guarda solo las referencias y el servidor imprime sin red. Una
 * referencia cuyo archivo no está queda tal cual: el documento se imprime sin ese dibujo o con la fuente de respaldo.
 */
export async function inyectarRecursos(html: string): Promise<string> {
  const contenidos = new Map<string, string | null>();
  for (const m of html.matchAll(RECURSO)) {
    const ruta = m[2] ? `dibujos/${m[2]}` : `fuentes/${m[3]}`;
    if (!contenidos.has(ruta)) contenidos.set(ruta, await recursoBase64(ruta));
  }
  return html.replace(RECURSO, (todo, atributo: string | undefined, dibujo: string | undefined, fuente: string | undefined) => {
    const base64 = contenidos.get(dibujo ? `dibujos/${dibujo}` : `fuentes/${fuente}`);
    if (!base64) return todo;
    return dibujo
      ? `${atributo}="data:image/png;base64,${base64}"`
      : `url(data:font/${fuente!.endsWith('.woff2') ? 'woff2' : 'woff'};base64,${base64})`;
  });
}

const REFERENCIA_CLIENTE = /<img class="ref" src="neltume-referencia:([0-9a-f]{64}\.(?:jpg|png|webp))" alt="">/g;
/** Origen ficticio desde el que la página pide las imágenes del cliente: `generarPdf` las sirve desde el disco. */
const ORIGEN_REFERENCIAS = 'https://referencias.neltume.invalid/';
/** Lado mayor con que se imprime una imagen del cliente: nítida a su tamaño en la hoja y liviana en el PDF. */
const LADO_IMAGEN_PX = 1000;
/** Presupuesto de las imágenes de un documento: deja margen bajo el tope de 5 MiB del estándar (§8.4). */
const PRESUPUESTO_IMAGENES_BYTES = 4 * 1024 * 1024;

/**
 * Apunta las imágenes del cliente (`neltume-referencia:`) a `ORIGEN_REFERENCIAS`, de donde las sirve `generarPdf`. Se
 * piden por la red de la página y no van en base64 en el HTML: una foto de teléfono pesa varios MB. Una imagen cuyo
 * archivo ya no está se omite, sin dejar el ícono de imagen rota.
 */
export async function inyectarReferencias(html: string, directorioDatos: string) {
  const archivos = new Map<string, boolean>();
  for (const [, archivo] of html.matchAll(REFERENCIA_CLIENTE))
    if (!archivos.has(archivo))
      archivos.set(archivo, await access(join(carpetaReferencias(directorioDatos), archivo)).then(() => true, () => false));
  const conReferencias = html.replace(REFERENCIA_CLIENTE, (_, archivo: string) =>
    archivos.get(archivo) ? `<img class="ref" src="${ORIGEN_REFERENCIAS}${archivo}" crossorigin="anonymous" alt="">` : '',
  );
  // Si todas las imágenes de un ítem faltan, se quita también su rótulo (el nombre del ítem): un título sin imagen no
  // dice nada (auditoría BUG-041).
  return conReferencias.replace(
    /<div class="imagenes-item">([\s\S]*?)<\/div><\/div>/g,
    (bloque, interior: string) => (interior.includes('<img class="ref"') ? bloque : ''),
  );
}

/**
 * Pie de cada página: los datos de Neltume que trae el documento (`<meta name="neltume-pie">`, ya escapados) y el número
 * de página. Un documento anterior (un snapshot sin esa marca) lleva solo el número, como se imprimió. Un documento del
 * estándar lo lleva a 7,5 pt y en Instrument Sans: el pie se imprime aparte del cuerpo y no ve sus fuentes, así que la
 * suya va incrustada en el mismo pie.
 */
async function piePagina(html: string) {
  const datos = html.match(/<meta name="neltume-pie" content="([^"]*)">/)?.[1] ?? '';
  const pagina = '<span style="white-space:nowrap">Página <span class="pageNumber"></span> de <span class="totalPages"></span></span>';
  if (estiloDe(html) < 1)
    return `<div style="width:100%;padding:0 14mm;font:7px Helvetica,Arial,sans-serif;color:#58615a;display:flex;justify-content:space-between;gap:12px"><span>${datos}</span>${pagina}</div>`;
  const fuente = await recursoBase64('fuentes/instrument-sans-latin-400-normal.woff');
  const rostro = fuente
    ? `<style>@font-face{font-family:'Instrument Sans';src:url(data:font/woff;base64,${fuente}) format('woff')}</style>`
    : '';
  // Con la dirección configurada los datos no caben en una línea: pasan a dos y «Página n de m» queda en la última.
  return `${rostro}<div style="width:100%;padding:0 14mm;font:7.5pt 'Instrument Sans',Helvetica,Arial,sans-serif;color:#58615a;display:flex;justify-content:space-between;align-items:flex-end;gap:12px"><span>${datos}</span>${pagina}</div>`;
}

// Un solo Chromium reutilizado entre documentos: lanzarlo cuesta más que imprimir. Se cierra tras un
// rato sin uso y se descarta ante cualquier falla, para que el siguiente documento parta limpio.
const INACTIVIDAD_MS = 5 * 60_000;
let navegador: Promise<Browser> | null = null;
/** `navegador` todavía está arrancando: aún no hay un Chromium que descartar. */
let lanzando = false;
let enUso = 0;
let cierreInactivo: NodeJS.Timeout | undefined;

/**
 * El arranque tiene su propio plazo: lo comparten todos los documentos que esperan, así que no puede ser el de quien
 * lo pidió primero (el healthcheck, 8 s; un documento que vence al instante) o haría fallar a los demás. Cada
 * documento sigue con su plazo, en el `Promise.race` de `prepararPdf` y `generarPdf`.
 */
function obtenerNavegador() {
  if (!navegador) {
    const lanzado = chromium.launch({ headless: true, executablePath: chromiumPath(), timeout: PLAZO_PDF_MS });
    navegador = lanzado;
    lanzando = true;
    lanzado.then(
      (b) => {
        if (navegador === lanzado) lanzando = false;
        b.on?.('disconnected', () => {
          if (navegador === lanzado) navegador = null;
        });
      },
      () => {
        if (navegador === lanzado) {
          navegador = null;
          lanzando = false;
        }
      },
    );
  }
  return navegador;
}

/** Causa original para el registro técnico: solo la primera línea, sin el registro de llamadas de Playwright. */
const causa = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).split('\n')[0].slice(0, 300);

/**
 * Comprueba que Chromium arranca y abre una página antes de reservar un número. Se llama fuera del
 * bloqueo del estado y con plazo total: un Chromium colgado no deja esperando a nadie.
 */
export async function prepararPdf(plazoMs = PLAZO_PDF_MS) {
  enUso++;
  clearTimeout(cierreInactivo);
  let temporizador: NodeJS.Timeout | undefined;
  let fallo = false;
  try {
    await Promise.race([
      // Si la página llega después del plazo, igual se cierra.
      obtenerNavegador()
        .then((browser) => browser.newPage())
        .then((page) => page.close().catch(() => {})),
      new Promise<never>((_, rechazar) => {
        temporizador = setTimeout(
          () => rechazar(new Error(`Chromium no abrió una página en ${plazoMs} ms.`)),
          plazoMs,
        );
      }),
    ]);
  } catch (error) {
    fallo = true;
    throw new ErrorPdf(`No se pudo preparar Chromium antes de reservar el documento: ${causa(error)}`);
  } finally {
    clearTimeout(temporizador);
    enUso--;
    // Un navegador que no abre páginas no se reutiliza; uno que aún arranca solo va lento, y lo siguen esperando otros.
    if (fallo && !enUso && !lanzando) await cerrarNavegadorPdf();
    else if (!enUso) programarCierre();
  }
}

/** Cierra el Chromium compartido (también al terminar los tests o al apagar el servidor). */
export async function cerrarNavegadorPdf() {
  clearTimeout(cierreInactivo);
  const actual = navegador;
  navegador = null;
  lanzando = false;
  const browser = await actual?.catch(() => null);
  await browser?.close().catch(() => {});
}

function programarCierre() {
  clearTimeout(cierreInactivo);
  cierreInactivo = setTimeout(() => {
    if (!enUso) void cerrarNavegadorPdf();
  }, INACTIVIDAD_MS);
  cierreInactivo.unref?.();
}

/**
 * Genera el PDF con un plazo total, fuera del bloqueo del estado. Nunca sobrescribe un documento
 * existente (link falla con EEXIST) y deja el archivo solo legible por el proceso.
 */
export async function generarPdf(
  directorio: string,
  archivo: string,
  html: string,
  plazoMs = PLAZO_PDF_MS,
  opciones: {
    /** Imprime el logo vigente de esta base (al regenerar desde un snapshot). */
    logoDe?: Database.Database;
    /** Directorio de datos con las referencias del cliente, si no es `directorio`. */
    referenciasDe?: string;
  } = {},
) {
  const carpeta = join(directorio, 'pdf');
  await mkdir(carpeta, { recursive: true, mode: 0o700 });
  await chmod(carpeta, 0o700);
  const temporal = join(carpeta, `.${randomUUID()}.pdf`);
  const datos = opciones.referenciasDe ?? directorio;
  const documento = await inyectarReferencias(
    await inyectarRecursos(await inyectarLogo(html, opciones.logoDe && (await logoVigente(opciones.logoDe)))),
    datos,
  );
  let pagina: Page | undefined;
  let vencido = false;
  let temporizador: NodeJS.Timeout | undefined;
  /** Bytes que ocupan las imágenes ya reducidas de este documento (para avisar si no caben). */
  let imagenesBytes = 0;
  enUso++;
  clearTimeout(cierreInactivo);
  const tarea = (async () => {
    const browser = await obtenerNavegador();
    if (vencido) return;
    const page = await browser.newPage();
    pagina = page;
    page.setDefaultTimeout(plazoMs);
    // Sin red: solo se sirven las imágenes del cliente, desde el disco.
    await page.route('**/*', async (route) => {
      const archivo = route.request().url().startsWith(ORIGEN_REFERENCIAS)
        ? route.request().url().slice(ORIGEN_REFERENCIAS.length)
        : null;
      if (archivo && ARCHIVO_REFERENCIA.test(archivo))
        await route.fulfill({ path: join(carpetaReferencias(datos), archivo), headers: { 'Access-Control-Allow-Origin': '*' } });
      else await route.abort();
    });
    await page.setContent(documento, { waitUntil: 'load', timeout: plazoMs });
    // Las fuentes incrustadas se cargan aparte: se imprime recién con ellas, no con la de respaldo.
    await page.evaluate(() => document.fonts.ready);
    // Las fotos del cliente se reducen antes de imprimir: el PDF de la nota tiene un tope de tamaño (estándar §8.4).
    // Cada una recibe una parte del presupuesto del documento; si no cabe, se baja la calidad y luego el tamaño
    // (auditoría BUG-004: 28 fotos con textura pesaban 6,58 MiB).
    // Bajo tsx (los scripts de terminal, como `npm run integracion -- enviar`), esbuild envuelve la función interna
    // `codificar` con `__name`, que no existe en la página: sin esta definición ningún PDF se imprimía.
    await page.evaluate('globalThis.__name ??= (f) => f');
    const fotos = await page.evaluate(async ({ lado, presupuesto }) => {
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('img.ref'));
      const codificar = (img: HTMLImageElement, medida: number, calidad: number) => {
        const escala = Math.min(1, medida / Math.max(img.naturalWidth, img.naturalHeight));
        const lienzo = document.createElement('canvas');
        lienzo.width = Math.max(1, Math.round(img.naturalWidth * escala));
        lienzo.height = Math.max(1, Math.round(img.naturalHeight * escala));
        const ctx = lienzo.getContext('2d')!;
        // Fondo blanco: una imagen con transparencia no queda negra en JPEG.
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, lienzo.width, lienzo.height);
        ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
        img.src = lienzo.toDataURL('image/jpeg', calidad);
      };
      let medida = lado;
      let calidad = 0.8;
      const parte = imgs.length ? presupuesto / imgs.length : presupuesto;
      let total = 0;
      for (const img of imgs) {
        if (!img.naturalWidth) {
          img.remove();
          continue;
        }
        codificar(img, medida, calidad);
        let intentos = 0;
        // El base64 ocupa ~4/3 de los bytes: se compara contra la parte del presupuesto ya convertida.
        while (img.src.length > parte * (4 / 3) && intentos++ < 8) {
          if (calidad > 0.5) calidad = Math.round((calidad - 0.1) * 10) / 10;
          else {
            medida = Math.max(320, Math.round(medida * 0.8));
            calidad = 0.7;
          }
          codificar(img, medida, calidad);
        }
        await img.decode();
        total += Math.round((img.src.length * 3) / 4);
      }
      return total;
    }, { lado: LADO_IMAGEN_PX, presupuesto: PRESUPUESTO_IMAGENES_BYTES });
    imagenesBytes = fotos;
    await page.pdf({
      path: temporal,
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      // Numeración en el margen inferior: en documentos largos cada hoja dice cuántas son.
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: await piePagina(html),
    });
  })();
  let fallo = false;
  try {
    await Promise.race([
      tarea,
      new Promise<never>((_, rechazar) => {
        temporizador = setTimeout(() => {
          vencido = true;
          rechazar(new ErrorPdf(`Chromium no terminó ${archivo} en ${plazoMs} ms.`));
        }, plazoMs);
      }),
    ]);
    await chmod(temporal, 0o600);
    try {
      await link(temporal, join(carpeta, archivo));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST')
        throw new ErrorPdf(`Ya existe ${archivo}; no se sobrescribe un documento emitido.`);
      if (['EXDEV', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP'].includes((error as NodeJS.ErrnoException).code ?? ''))
        await copyFile(temporal, join(carpeta, archivo), constants.COPYFILE_EXCL);
      else throw error;
    }
    // El estándar pide documentos de 5 MiB o menos: si no se pudo, queda el aviso en el registro en vez de un PDF
    // que la fábrica puede rechazar (auditoría BUG-004).
    const { size } = await stat(join(carpeta, archivo)).catch(() => ({ size: 0 }));
    if (size > 5 * 1024 * 1024)
      registrarError(
        'pdf',
        `${archivo} pesa ${(size / 1024 / 1024).toFixed(2)} MiB (tope 5 MiB); imágenes: ${(imagenesBytes / 1024 / 1024).toFixed(2)} MiB.`,
      );
  } catch (error) {
    fallo = !(error instanceof ErrorPdf && !vencido);
    throw error instanceof ErrorPdf
      ? error
      : new ErrorPdf(`Falló la generación de ${archivo}: ${causa(error)}`);
  } finally {
    clearTimeout(temporizador);
    enUso--;
    // Si venció el plazo, la tarea puede terminar después: su archivo temporal también se borra.
    void tarea.catch(() => {}).finally(() => rm(temporal, { force: true }).catch(() => {}));
    await pagina?.close().catch(() => {});
    // Un navegador colgado o caído no se reutiliza; uno que aún arranca solo va lento, y lo siguen esperando otros.
    if (fallo && !enUso && !lanzando) await cerrarNavegadorPdf();
    else if (!enUso) programarCierre();
    await rm(temporal, { force: true });
  }
}
