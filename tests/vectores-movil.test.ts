// Paridad con la app de Android: corre las reglas de presentación de la web sobre una tabla de entradas y compara
// el resultado con android/nucleo/src/test/resources/vectores/vectores.json. Las pruebas Kotlin del núcleo
// (`./gradlew :nucleo:test` en android/) verifican las mismas entradas con las funciones portadas. Si una regla cambia
// aquí, esta prueba falla hasta regenerar los vectores; entonces falla Kotlin hasta portar el cambio.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  autoria,
  decimalCampo,
  estadoPago,
  fechaCorta,
  fechaHora,
  fechaLarga,
  leerMedida,
  limpiarTermino,
  medidaProducto,
  mesAnio,
  nombreProducto,
  numeroCotizacion,
  partesArchivo,
  pct,
  plural,
  resumenCambios,
  resumenTexto,
  sinMedida,
  validez,
} from '@/app/formato';
import { describirProducto, medidaReferencia, metrosTexto } from '@/catalogo/escalones';
import type { Producto } from '@/catalogo/tipos';
import {
  errorMargenTexto,
  interpretarCifra,
  leerPesos,
  leerPorcentaje,
  leerPorcentajeConSigno,
} from '@/negocio/cifras';
import { normalizarRut } from '@/negocio/cliente';
import { descuentoAutomatico, errorDescuento, errorTramos, textoTramo } from '@/negocio/descuento-cantidad';
import { errorCantidadFlete, errorUnitarioFlete } from '@/negocio/flete';
import {
  lugarReceptorFila,
  textoBajoDespacho,
  textoFacturacionFila,
  textoFacturada,
  textoNotaFila,
  textoSalida,
} from '@/negocio/despachos';
import { errorNumeroManual, errorNumeroNuevo, serieDe, type Numeracion } from '@/negocio/numeracion';
import {
  descripcionFlete,
  etiquetaEvento,
  etiquetaFacturacion,
  puedeAnular,
  retrocesoOperativo,
  type Cotizacion,
} from '@/negocio/estado';
import {
  etiquetaDocumentoFacturacion,
  faltanDatosFactura,
  combinarReceptorConRegistro,
  mismosReceptores,
  receptorAGuardar,
  receptorDesdeSugerencia,
  textoCopiarFactura,
  validarReceptor,
} from '@/negocio/facturacion';
import { descripcionAGuardar, descripcionEditable, descripcionGenerada, descripcionItem } from '@/negocio/descripcion-item';
import { dimensionesEnMilimetros } from '@/negocio/medidas';
import { avancePedido } from '@/negocio/pasos';
import { preguntasPendientes } from '@/negocio/pendientes';
import { tamanoReferencia } from '@/negocio/personalizados';
import { categoriaMargen, MARGENES_INICIALES, margenEstandar, margenProducto, pesos, porcentaje, porcentajeIva } from '@/negocio/precios';
import { textoMargen } from '@/negocio/ganancia';
import { descuentoEscrito, errorDescuentoItem } from '@/negocio/descuento-item';
import { SIN_CATALOGO } from '@/negocio/personalizados';
import { fechaLocal } from '@/negocio/vigencia';

import {
  APROBADA,
  CIFRAS,
  COMPLETA,
  DESCRIPCIONES,
  DESPACHOS_FILA,
  EDITABLE_VACIO,
  FACTURACIONES_DESPACHO,
  FECHAS,
  INDICES_DESCRIPCION,
  MEDIDAS,
  NOMBRES,
  NOTAS_FILA,
  NUMERACION,
  PENDIENTES,
  PRODUCTOS,
  PRODUCTOS_MARGEN,
  RECEPTORES,
  RECEPTOR_LINGUE,
  RECEPTOR_VACIO,
  REGISTRO,
  RUTS,
  SERIE,
  TEXTOS_DESCRIPCION,
  TRAMOS,
  cotizacion,
} from './vectores-movil-datos';

const ARCHIVO = join(
  dirname(new URL(import.meta.url).pathname),
  '../android/nucleo/src/test/resources/vectores/vectores.json',
);

/** NaN no existe en JSON: viaja como el texto «NaN». */
const valor = (x: unknown): unknown =>
  typeof x === 'number' && Number.isNaN(x) ? 'NaN' : x === undefined ? null : x;
const casos = <A extends unknown[]>(f: (...a: A) => unknown, entradas: A[]) =>
  entradas.map((entrada) => ({ entrada, salida: valor(f(...entrada)) }));

function vectores() {
  return {
    pesos: casos(pesos, [[0], [5], [999], [1000], [1500], [9999], [10000], [1547768], [-1500], [100000000]]),
    porcentaje: casos(porcentaje, [[0], [19], [2.5], [12.345], [0.005], [50], [33.333], [1000.5]]),
    porcentajeIva: casos(porcentajeIva, [[0.19], [0.1], [0.195]]),
    pct: casos(pct, [[19], [2.5], [0]]),
    metrosTexto: casos(metrosTexto, [[0.8], [0.835], [2.1], [2.4], [0.8355], [3], [0.80049], [1234.5]]),
    decimalCampo: casos(decimalCampo, [[0.8], [2.1], [1234.5], [0.12345], [3]]),
    fechaCorta: casos(fechaCorta, FECHAS.map((f) => [f])),
    fechaLarga: casos(fechaLarga, FECHAS.map((f) => [f])),
    mesAnio: casos(mesAnio, FECHAS.map((f) => [f])),
    fechaLocal: casos(fechaLocal, FECHAS.map((f) => [f])),
    fechaHora: casos(fechaHora, [...FECHAS, '2026-09-05T03:07:00Z', '2026-09-05T04:05:00Z', '2026-06-05T16:00:00Z', '2026-05-01T12:00:00Z'].map((f) => [f])),
    partesArchivo: casos(partesArchivo, [[0], [5000], [5001], [12001], [7300], [5, 2], [4, 2]]),
    interpretarCifra: casos(interpretarCifra, CIFRAS.map((c) => [c])),
    leerPesos: casos(leerPesos, [['$15.000'], ['15.000'], [''], ['$ 1.234.567'], ['45,990'], ['12,5'], ['abc']]),
    leerPorcentaje: casos(leerPorcentaje, [['2,5'], ['2.5'], ['2,5 %'], [''], ['10'], ['1.000'], ['x']]),
    leerPorcentajeConSigno: casos(leerPorcentajeConSigno, [['-10'], ['−10,5 %'], ['-'], ['%'], ['15']]),
    errorMargenTexto: casos(errorMargenTexto, [['42'], ['-60'], ['501'], ['2,345'], ['abc'], ['-50'], ['500']]),
    leerMedida: casos(leerMedida, MEDIDAS),
    limpiarTermino: casos(limpiarTermino, [['N° 323'], ['nº323'], ['nro. 323'], ['Nro 323'], ['n 323'], ['Nuñez'], ['  Juan  '], ['nro'], ['N°'], ['323'], ['n'], ['NRO.12']]),
    normalizarRut: casos(normalizarRut, RUTS.map((r) => [r])),
    nombreProducto: casos(nombreProducto, NOMBRES.map((n) => [n])),
    sinMedida: casos(sinMedida, NOMBRES.map((n) => [nombreProducto(n)])),
    medidaProducto: casos(medidaProducto, PRODUCTOS.map((p) => [p])),
    describirProducto: casos(describirProducto, [
      ...PRODUCTOS.map((p) => [p] as [Producto]),
      ...PRODUCTOS.map((p) => [p, { ancho: 0.8, alto: 2.15 }] as [Producto, { ancho: number; alto: number }]),
      [PRODUCTOS[2], { alto: 3.6 }] as [Producto, { alto: number }],
    ]),
    medidaReferencia: casos(medidaReferencia, PRODUCTOS.map((p) => [p])),
    dimensionesEnMilimetros: casos(dimensionesEnMilimetros, [
      [0.8, 2.1, 'hoja'],
      [0.8, 2.1, 'vano'],
      [0.8, null, null],
      [null, 3.6, undefined],
      [null, null, 'hoja'],
      [0.8355, 2.0999, 'no_especificado'],
    ]),
    plural: casos(plural, [[1, 'ítem'], [2, 'ítem'], [0, 'registro'], [3, 'ítem pendiente', 'ítems pendientes']]),
    numeroCotizacion: casos(numeroCotizacion, [[323], [null], [0]]),
    estadoPago: casos(estadoPago, [
      [{ estado: 'emitida', pagado: 0, total: 1000, porcentajePagado: 0 }],
      [{ estado: 'aprobada', pagado: 500, total: 1000, porcentajePagado: 50 }],
      [{ estado: 'aprobada', pagado: 1000, total: 1000, porcentajePagado: 100 }],
      [{ estado: 'aprobada', pagado: 999, total: 1000, porcentajePagado: 99.9 }],
      [{ estado: 'aprobada', pagado: 1, total: 1000, porcentajePagado: 0.1 }],
      [{ estado: 'borrador', pagado: 0, total: 1000, porcentajePagado: 0 }],
    ]),
    autoria: casos(autoria, [
      [{ creadaPor: 'Ana', emitidaPor: 'Ana', aprobadaPor: 'Luis', anuladaPor: null }],
      [{ creadaPor: 'Ana', emitidaPor: 'Luis', aprobadaPor: 'Ana', anuladaPor: 'Ana' }],
      [{ creadaPor: null, emitidaPor: null, aprobadaPor: null, anuladaPor: null }],
      [{ creadaPor: 'Ana', emitidaPor: 'Ana', aprobadaPor: 'Ana', anuladaPor: null }],
    ]),
    resumenCambios: casos(resumenCambios, [
      [{
        agregados: [{ indice: 0, descripcion: 'HUILO HUILO PINO OREGON 0,80 MT X 2,10 MT' }],
        quitados: [{ indice: 1, descripcion: 'MARCO LENGA 2X4 PULG KIT' }],
        modificados: [{ antes: { indice: 2, descripcion: 'A' }, despues: { indice: 2, descripcion: 'RANCO RAULÍ 0,90 MT X 2,40 MT' } }],
        cliente: ['nombre', 'rut', 'comuna'],
      }],
      [{ agregados: [], quitados: [], modificados: [], cliente: ['telefono'] }],
      [undefined],
    ]),
    avancePedido: casos(avancePedido, [
      [{ estado: 'borrador', operacion: 'sin_pedido', notas: 0, pagado: 0, total: 0, facturada: false }],
      [{ estado: 'emitida', operacion: 'sin_pedido', notas: 0, pagado: 0, total: 1000, facturada: false }],
      [{ estado: 'aprobada', operacion: 'sin_pedido', notas: 0, pagado: 500, total: 1000, facturada: false }],
      [{ estado: 'aprobada', operacion: 'pagada', notas: 2, pagado: 1000, total: 1000, facturada: false }],
      [{ estado: 'aprobada', operacion: 'completada', notas: 1, pagado: 1000, total: 1000, facturada: true }],
      [{ estado: 'anulada', operacion: 'sin_pedido', notas: 0, pagado: 0, total: 1000, facturada: false }],
    ]),
    puedeAnular: casos(puedeAnular, [
      [cotizacion({ estado: 'borrador', numero: null })],
      [cotizacion({ estado: 'anulada' })],
      [cotizacion({ estado: 'reemplazada' })],
      [cotizacion({ estado: 'aprobada', estadoOperativo: 'despachada' })],
      [cotizacion({ estado: 'aprobada', facturacion: { estado: 'facturada', documento: null, receptor: null, tipo: 'boleta', identificadorExterno: '1', fecha: null } })],
      [APROBADA],
      [COMPLETA],
    ]),
    retrocesoOperativo: casos(retrocesoOperativo, [
      [APROBADA],
      [{ ...APROBADA, estadoOperativo: 'lista_despacho' as const }],
      [{ ...APROBADA, estadoOperativo: 'pedido_generado' as const, notas: [] }],
      [{ ...APROBADA, notas: [APROBADA.notas[0]] }],
      [COMPLETA],
    ]),
    descripcionFlete: casos(descripcionFlete, [
      [COMPLETA],
      [{ ...COMPLETA, despacho: { direccion: null, transporte: 'Otro' } }],
      [{ ...COMPLETA, fleteDescripcion: 'Flete especial' }],
      [{ ...COMPLETA, despacho: null }],
    ]),
    etiquetaFacturacion: casos(etiquetaFacturacion, [
      [undefined],
      [{ estado: 'facturada', documento: null, receptor: null, tipo: 'boleta', identificadorExterno: '45', fecha: null }],
      [{ estado: 'facturada', documento: null, receptor: null, tipo: 'factura', identificadorExterno: null, fecha: null }],
    ]),
    textoFacturacionFila: casos(textoFacturacionFila, FACTURACIONES_DESPACHO.map((f) => [f])),
    textoFacturada: casos(textoFacturada, FACTURACIONES_DESPACHO.map((f) => [f])),
    lugarReceptorFila: casos(lugarReceptorFila, FACTURACIONES_DESPACHO.map((f) => [f])),
    textoSalida: casos(textoSalida, DESPACHOS_FILA.map((d) => [d])),
    textoBajoDespacho: casos(textoBajoDespacho, DESPACHOS_FILA.map((d) => [d])),
    textoNotaFila: casos(textoNotaFila, NOTAS_FILA.map((n) => [n])),
    etiquetaEvento: Object.entries(etiquetaEvento).map(([k, v]) => ({ entrada: [k], salida: v })),
    textoCopiarFactura: casos(textoCopiarFactura, RECEPTORES.map((r) => [r])),
    faltanDatosFactura: casos(faltanDatosFactura, RECEPTORES.map((r) => [r])),
    etiquetaDocumentoFacturacion: casos(etiquetaDocumentoFacturacion, [
      [{ estado: 'pendiente', documento: 'boleta' }],
      [{ estado: 'pendiente', documento: 'factura', receptor: RECEPTORES[0] }],
      [{ estado: 'pendiente', documento: 'factura', receptor: null }],
      [{ estado: 'facturada', tipo: 'factura', receptor: null }],
      [{}],
    ]),
    errorCantidadFlete: casos(errorCantidadFlete, ['1', '10000', '0', '10001', '', ' 5 ', '2.5', '5.0', '1e3', '-3', 'abc'].map((v) => [v])),
    errorUnitarioFlete: casos(errorUnitarioFlete, ['', ' ', '0', '$15.000', '15000', '100.000.000', '100.000.001', '12,5', '45,990', 'abc', '-5'].map((v) => [v])),
    errorNumeroManual: casos(errorNumeroManual, [
      ...['', '324', '1.323', '1323', '323', '300', '1324', '2000', '0', '00', '12a', '-4', '0300'].map((v): [string, Numeracion | null] => [v, SERIE]),
      ...['1000000', '-4', ''].map((v): [string, Numeracion | null] => [v, null]),
    ]),
    serieDe: casos(serieDe, [
      [NUMERACION, 'cotizacion', null],
      [NUMERACION, 'nota', 'panguipulli'],
      [NUMERACION, 'nota', 'santiago'],
      [NUMERACION, 'nota', null],
      [{ ...SERIE }, 'nota', 'santiago'],
      [null, 'cotizacion', null],
    ]),
    errorNumeroNuevo: casos(errorNumeroNuevo, [
      ...['', '  ', '0', '12a', '-5', '323', '1.250', '1 250', '1.323', '1.324', '5000', '100'].map((v): [string, number, Numeracion | null] => [v, 323, SERIE]),
      ...['5000', '323'].map((v): [string, number, Numeracion | null] => [v, 323, null]),
      ['600', 577, NUMERACION.notas!.panguipulli!],
    ]),
    errorDescuento: casos(errorDescuento, [
      ['12,5', 50], ['0', 50], ['50', 50], ['51', 50], ['1,234', 50], ['', 50], ['abc', 50], ['-1', 50], ['7.5', 12.5], ['13', 12.5], ['2,5 %', 50],
    ]),
    descuentoAutomatico: casos(descuentoAutomatico, [
      [{ descuentoMaximo: 50, descuentosPorCantidad: TRAMOS }, 0],
      [{ descuentoMaximo: 50, descuentosPorCantidad: TRAMOS }, 10],
      [{ descuentoMaximo: 50, descuentosPorCantidad: TRAMOS }, 19],
      [{ descuentoMaximo: 50, descuentosPorCantidad: TRAMOS }, 25],
      [{ descuentoMaximo: 6, descuentosPorCantidad: TRAMOS }, 25],
      [{ descuentoMaximo: 50, descuentosPorCantidad: [{ desdePuertas: 5, porcentaje: 3.456 }] }, 5],
      [{ descuentoMaximo: 50, descuentosPorCantidad: [] }, 30],
    ]),
    receptorAGuardar: casos(receptorAGuardar, [
      [{ razonSocial: '  Lingue SpA ', rut: '76543210-3', giro: 'Construcción', direccion: 'Camino 4', comuna: '', correo: ' a@b.cl ' }],
      [{ razonSocial: '', rut: ' 1-2 ', giro: '  ', direccion: 'x', comuna: 'Pucón', correo: '' }],
      [{ razonSocial: 'A', rut: '', giro: 'B', direccion: 'C', comuna: 'D', correo: 'E' }],
      [{ razonSocial: 'A', rut: '7.123.456-k', giro: 'B', direccion: 'C', comuna: 'D', correo: 'E' }],
    ]),
    validarReceptor: casos(validarReceptor, [
      [{ ...EDITABLE_VACIO }],
      [{ ...EDITABLE_VACIO, rut: '76543210-3', correo: 'facturas@empresa.cl' }],
      [{ ...EDITABLE_VACIO, rut: '76543210-4', correo: 'facturas@' }],
      [{ ...EDITABLE_VACIO, rut: '  ', correo: ' a@b.cl ' }],
      [{ ...EDITABLE_VACIO, rut: 'abc', correo: 'sin arroba' }],
    ]),
    mismosReceptores: casos(mismosReceptores, [
      [null, null],
      [null, { ...RECEPTOR_VACIO, comuna: '  ' }],
      [null, RECEPTOR_LINGUE],
      [RECEPTOR_LINGUE, { ...RECEPTOR_LINGUE }],
      [RECEPTOR_LINGUE, { ...RECEPTOR_LINGUE, correo: 'otro@b.cl' }],
      [RECEPTOR_LINGUE, { ...RECEPTOR_LINGUE, comuna: null }],
    ]),
    combinarReceptorConRegistro: casos(combinarReceptorConRegistro, [
      [{ nombre: 'Lingue', rut: '76543210-3', giro: null, direccion: 'Camino 4', comuna: null }, REGISTRO],
      [null, REGISTRO],
      [{ nombre: 'Lingue' }, { ...REGISTRO, receptorFacturacion: RECEPTOR_LINGUE }],
      [{ nombre: 'Lingue' }, { ...REGISTRO, receptorFacturacion: { ...RECEPTOR_LINGUE, correo: null } }],
      [{ nombre: 'Lingue' }, { ...REGISTRO, receptorFacturacion: { ...RECEPTOR_VACIO, giro: ' ' } }],
    ]),
    receptorDesdeSugerencia: casos(receptorDesdeSugerencia, [
      [{ nombre: 'Lingue', rut: '76543210-3', giro: 'Obras', direccion: null, comuna: 'Pucón', correo: 'a@b.cl', receptorFacturacion: null }],
      [{ nombre: 'Lingue', correo: 'a@b.cl', receptorFacturacion: { ...RECEPTOR_LINGUE, correo: null } }],
      [{ nombre: 'Lingue', correo: 'a@b.cl', receptorFacturacion: RECEPTOR_LINGUE }],
      [{ nombre: 'Lingue', receptorFacturacion: { ...RECEPTOR_VACIO } }],
    ]),
    textoTramo: casos(textoTramo, [[{ desdePuertas: 10, porcentaje: 5 }], [{ desdePuertas: 20, porcentaje: 7.5 }]]),
    errorTramos: casos(errorTramos, [
      [[{ desdePuertas: 10, porcentaje: 5 }], 50],
      [[{ desdePuertas: 1, porcentaje: 5 }], 50],
      [[{ desdePuertas: 10, porcentaje: 0 }], 50],
      [[{ desdePuertas: 10, porcentaje: 60 }], 50],
      [[{ desdePuertas: 10, porcentaje: 2.345 }], 50],
      [[{ desdePuertas: 10, porcentaje: 5 }, { desdePuertas: 10, porcentaje: 6 }], 50],
    ]),
    tamanoReferencia: casos(tamanoReferencia, [[100], [1024], [350000], [1048576], [2500000], [10485760]]),
    validez: casos(validez, [[COMPLETA], [{ ...COMPLETA, vence: null }], [null]]),
    categoriaMargen: casos(categoriaMargen, PRODUCTOS_MARGEN.map((p) => [p])),
    margenProducto: casos(margenProducto, [
      ...PRODUCTOS_MARGEN.map((p) => [p, { ajuste: 0.25, margenes: MARGENES_INICIALES }] as Parameters<typeof margenProducto>),
      [PRODUCTOS[0], { ajuste: 0.3 }],
      [PRODUCTOS[0], { ajuste: 0.3, margenes: { otros: 0.4 } as unknown as typeof MARGENES_INICIALES }],
      [PRODUCTOS[1], { ajuste: 0.3, margenes: {} as typeof MARGENES_INICIALES }],
    ]),
    // Con precio de venta fijo, su margen; uno fuera del rango permitido (más de 500 %) no vale y usa la categoría.
    margenEstandar: casos(margenEstandar, [
      [PRODUCTOS_MARGEN[0], { ajuste: 0.25, margenes: MARGENES_INICIALES }],
      [{ ...PRODUCTOS_MARGEN[0], precioNeto: 18200, precioVenta: 36400 }, { ajuste: 0.25, margenes: MARGENES_INICIALES }],
      [{ ...PRODUCTOS_MARGEN[0], precioNeto: 12345, precioVenta: 20000 }, { ajuste: 0.25 }],
      [{ ...PRODUCTOS_MARGEN[0], precioNeto: 18200, precioVenta: 200000 }, { ajuste: 0.25, margenes: MARGENES_INICIALES }],
    ]),
    textoMargen: casos(textoMargen, [[0.85, 0.42, 'linea'], [0.55, 0.55, 'categoria'], [0.25, 0.3333, 'cotizacion'], [1.2, -0.1, 'precio']]),
    errorDescuentoItem: casos(errorDescuentoItem, [
      ['porcentaje', '15', 155000], ['porcentaje', '15,5 %', 155000], ['porcentaje', '101', 155000], ['porcentaje', '12,345', 155000],
      ['porcentaje', '-5', 155000], ['porcentaje', 'abc', 155000], ['porcentaje', '', 155000], ['monto', '$5.000', 155000],
      ['monto', '200.000', 155000], ['monto', '12,5', 155000], ['monto', 'x', 155000], ['monto', '', 155000], ['monto', '155000', 155000],
    ]),
    descuentoEscrito: casos(descuentoEscrito, [
      ['porcentaje', '15'], ['porcentaje', '12,345'], ['porcentaje', ''], ['porcentaje', '0'], ['monto', '$5.000'], ['monto', ''], ['monto', 'x'],
    ]),
    SIN_CATALOGO: casos(() => [...SIN_CATALOGO].sort(), [[]]),
    descripcionItem: casos(descripcionItem, INDICES_DESCRIPCION.map((i) => [DESCRIPCIONES, i])),
    descripcionGenerada: casos(descripcionGenerada, INDICES_DESCRIPCION.map((i) => [DESCRIPCIONES, i])),
    descripcionEditable: casos(descripcionEditable, INDICES_DESCRIPCION.map((i) => [DESCRIPCIONES, i])),
    descripcionAGuardar: casos(
      descripcionAGuardar,
      INDICES_DESCRIPCION.flatMap((i) =>
        TEXTOS_DESCRIPCION.map((t) => [DESCRIPCIONES, i, t === '=' ? descripcionEditable(DESCRIPCIONES, i) : t] as [Cotizacion, number, string]),
      ),
    ),
    preguntasPendientes: casos(preguntasPendientes, [[PENDIENTES as unknown as Pick<Cotizacion, 'solicitudes' | 'incompletos'>]]),
    resumenTexto: casos(resumenTexto, [[COMPLETA], [cotizacion({ cliente: { nombre: null, rut: null, giro: null, telefono: null, direccion: null, comuna: null, proyecto: null }, numero: null, incompletos: [{ indice: 0, rechazo: { tipo: 'cantidad_invalida', valor: null, disponibles: [] }, pregunta: '' }] })]]),
  };
}

describe('vectores de paridad con la app de Android', () => {
  it('coinciden con android/nucleo/src/test/resources/vectores/vectores.json', () => {
    const generado = `${JSON.stringify(vectores(), null, 1)}\n`;
    if (process.env.ACTUALIZAR_VECTORES === '1') {
      mkdirSync(dirname(ARCHIVO), { recursive: true });
      writeFileSync(ARCHIVO, generado);
    }
    let guardado = '';
    try {
      guardado = readFileSync(ARCHIVO, 'utf8');
    } catch {
      guardado = '';
    }
    expect(
      guardado === generado,
      'Cambió una regla que también usa la app de Android. Corre `ACTUALIZAR_VECTORES=1 npx vitest run tests/vectores-movil.test.ts` y luego `./gradlew :nucleo:test` en android/ para portar el cambio.',
    ).toBe(true);
  });
});
