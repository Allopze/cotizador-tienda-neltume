// Datos de entrada de tests/vectores-movil.test.ts: productos, cotizaciones y textos con que se corren las reglas que
// comparte la app de Android. Separados de la prueba para que ninguno de los dos archivos pase de 500 líneas.
import type { Producto } from '@/catalogo/tipos';
import type { Cotizacion } from '@/negocio/estado';
import type { NumeracionDocumentos } from '@/negocio/numeracion';
import type { ClienteRegistrado } from '@/negocio/cliente-registro';
import type { DespachoFila, FilaDespacho, NotaDespacho } from '@/negocio/despachos';

export const producto = (p: Partial<Producto>): Producto => ({
  codigo: 'HUIL-O-3',
  modelo: 'HUILO HUILO',
  familia: 'PUERTA',
  tipo: null,
  madera: 'PINO OREGON',
  medida: '0,8 A 0,85',
  anchoMin: 0.8,
  anchoMax: 0.85,
  altoMin: null,
  altoMax: null,
  largo: 2.1,
  precioNeto: 120000,
  descripcion: 'HUILO HUILO PINO OREGON 0,8 A 0,85 MT X 2,1 MT',
  filaOrigen: 10,
  ...p,
});

export const PRODUCTOS: Producto[] = [
  producto({}),
  producto({ codigo: 'RANC-1', modelo: 'RANCO', madera: 'RAULI', medida: '90 A 95', anchoMin: 0.9, anchoMax: 0.95, altoMin: 2.0, altoMax: 2.4, largo: 2.4 }),
  producto({ codigo: 'MAR-2X4', modelo: 'MARCO', familia: 'MARCO', madera: 'PINO OREGON', medida: '2X4', anchoMin: null, anchoMax: null, largo: 2.1 }),
  producto({ codigo: 'MAR-2X4-3', modelo: 'MARCO', familia: 'MARCO', madera: 'LENGA', medida: '2X4', anchoMin: null, anchoMax: null, largo: 3.6 }),
  producto({ codigo: 'SET-30X70', modelo: 'MARCO', familia: 'MARCO', tipo: 'SET DE MARCO', madera: 'PINO FINGER', medida: '30X70', anchoMin: null, anchoMax: null, largo: 2.1 }),
  producto({ codigo: 'MOL-1', modelo: 'GUARDAPOLVO', familia: 'MOLDURA', madera: 'PINO OREGON', medida: '1X4', anchoMin: null, anchoMax: null, largo: 3.2 }),
  producto({ codigo: 'PT-1', modelo: 'PIEZA T', familia: 'PIEZAS_T', madera: 'MARA', medida: '1X2', anchoMin: null, anchoMax: null, largo: 2.4 }),
];

export const cotizacion = (q: Partial<Cotizacion>): Cotizacion => ({
  id: '00000000-0000-4000-8000-000000000001',
  numero: 323,
  estado: 'emitida',
  cliente: { nombre: 'Juan Pérez', rut: '12.345.678-5', giro: null, telefono: '+56 9 1234 5678', direccion: null, comuna: 'Temuco', proyecto: 'Casa Lago' },
  solicitudes: [],
  montos: { lineas: [], subtotal: 0, descuentoPorcentaje: 0, descuento: 0, flete: 0, neto: 0, iva: 0, total: 0 },
  incompletos: [],
  historial: [],
  creada: '2026-10-01T12:00:00.000Z',
  actualizada: '2026-10-01T12:00:00.000Z',
  pdf: 'cotizacion-323.pdf',
  vence: '2026-10-15',
  descuento: 0,
  flete: 0,
  creadaPor: 'Paula',
  emitidaPor: 'Paula',
  aprobadaPor: null,
  anuladaPor: null,
  fechaAnulacion: null,
  motivoAnulacion: null,
  reemplazadaPor: null,
  versionCatalogo: null,
  notas: [],
  ...q,
});

export const linea = (p: Producto, extra: Record<string, unknown> = {}) => ({
  producto: p,
  cantidad: 3,
  precioUnitario: 222000,
  precioFabrica: p.precioNeto,
  margen: 0.85,
  total: 666000,
  indice: 0,
  anchoSolicitado: 0.8,
  altoSolicitado: 2.1,
  medidaSolicitada: null,
  tipoMedida: 'hoja' as const,
  ...extra,
});

export const COMPLETA = cotizacion({
  montos: {
    lineas: [
      linea(PRODUCTOS[0]),
      linea(PRODUCTOS[2], {
        cantidad: 2,
        precioUnitario: 45000,
        total: 81000,
        indice: 1,
        anchoSolicitado: null,
        altoSolicitado: 2.1,
        medidaSolicitada: '2X4',
        descuentoItem: { tipo: 'porcentaje', valor: 10 },
        descuentoUnitario: 4500,
      }),
    ],
    subtotal: 747000,
    descuentoPorcentaje: 5,
    descuento: 37350,
    flete: 30000,
    neto: 739650,
    iva: 140534,
    total: 880184,
  },
  descuento: 5,
  descuentoManual: true,
  flete: 30000,
  fleteCantidad: 2,
  despacho: { direccion: 'Calle 1', transporte: 'Starken', destino: 'Temuco' },
  observaciones: 'Entregar en obra',
  incompletos: [],
  reglas: { ajuste: 0.25, iva: 0.19, vigenciaDiasHabiles: 10, descuentoMaximo: 50 },
});

export const APROBADA = cotizacion({
  estado: 'aprobada',
  montos: { ...COMPLETA.montos },
  estadoOperativo: 'en_produccion',
  pagos: [{ id: 'p1', fecha: '2026-10-02', monto: 500000, observacion: null, usuario: 'Paula' }],
  notas: [
    {
      numero: 577,
      fabrica: 'panguipulli',
      pdf: 'nota-pedido-panguipulli-577.pdf',
      montos: COMPLETA.montos,
      fecha: '2026-10-03T12:00:00.000Z',
      despacho: { direccion: null, transporte: null },
      anulada: false,
      inicioProduccion: '2026-10-04T12:00:00.000Z',
    },
    {
      numero: 59,
      fabrica: 'santiago',
      pdf: 'nota-pedido-santiago-59.pdf',
      montos: COMPLETA.montos,
      fecha: '2026-10-03T12:00:00.000Z',
      despacho: { direccion: null, transporte: null },
      anulada: false,
      inicioProduccion: '2026-10-05T12:00:00.000Z',
      terminoProduccion: '2026-10-06T12:00:00.000Z',
    },
  ],
});

export const solicitud = (s: Record<string, unknown>) => ({
  modelo: null, madera: null, ancho: null, alto: null, medida: null, cantidad: 1, ...s,
});
/**
 * Descripción de cada clase de ítem: catálogo con medidas pedidas, pendiente con modelo, especial, catálogo con
 * descripción escrita a mano, pendiente sin modelo y libre.
 */
export const DESCRIPCIONES = cotizacion({
  estado: 'borrador',
  solicitudes: [
    solicitud({ modelo: 'HUILO HUILO', madera: 'PINO OREGON', ancho: 0.8, alto: 2.15 }),
    solicitud({ modelo: 'HUILO HUILO', madera: null, ancho: 0.8, alto: 2.1 }),
    solicitud({ modelo: 'Puerta vidriada', madera: 'Oregón', personalizado: { familia: 'PUERTA' }, precioUnitario: 200000 }),
    solicitud({ modelo: 'RANCO', madera: 'RAULI', descripcion: 'Castaya doble hoja' }),
    solicitud({ modelo: null, cantidad: 2 }),
    solicitud({ modelo: 'Instalación', personalizado: { familia: 'OTRO' }, precioUnitario: 50000 }),
  ],
  montos: {
    lineas: [
      linea(PRODUCTOS[0], { indice: 0, anchoSolicitado: 0.8, altoSolicitado: 2.15 }),
      linea(producto({ codigo: 'ESPECIAL', modelo: 'Puerta vidriada', madera: 'Oregón', descripcion: 'Puerta vidriada · Oregón' }), { indice: 2, anchoSolicitado: null, altoSolicitado: null }),
      linea(PRODUCTOS[1], { indice: 3, descripcionDocumento: 'Castaya doble hoja', anchoSolicitado: null, altoSolicitado: null }),
      linea(producto({ codigo: 'LIBRE', modelo: 'Instalación', familia: 'OTRO' as Producto['familia'], madera: '', medida: '', descripcion: 'Instalación' }), { indice: 5, anchoSolicitado: null, altoSolicitado: null }),
    ],
    subtotal: 0, descuentoPorcentaje: 0, descuento: 0, flete: 0, neto: 0, iva: 0, total: 0,
  },
  incompletos: [
    { indice: 1, pregunta: '¿Qué madera?', rechazo: { tipo: 'faltan_datos', campos: ['madera'], disponibles: {} } },
    { indice: 4, pregunta: '¿Qué producto?', rechazo: { tipo: 'faltan_datos', campos: ['modelo'], disponibles: {} } },
  ],
} as unknown as Partial<Cotizacion>);
export const INDICES_DESCRIPCION = [0, 1, 2, 3, 4, 5, 6];
/** «=» es el texto con que abre el campo (guardarlo tal cual no fija nada). */
export const TEXTOS_DESCRIPCION = ['=', '', '  ', 'HUILO HUILO PINO OREGON 0,8 A 0,85 MT X 2,1 MT', 'Huilo Huilo', 'Puerta vidriada · Oregón', 'Castaya doble hoja', ' Texto propio '];
/** Un producto por categoría de ganancia, más los bordes (enchapada sin Mara, finger desnudo, madera nueva). */
export const PRODUCTOS_MARGEN: Producto[] = [
  ...PRODUCTOS,
  producto({ modelo: 'MOLCO', madera: 'PREPINTADA', descripcion: 'MOLCO PREPINTADA 0,8 MT' }),
  producto({ modelo: 'COZ COZ', madera: 'MARA', tipo: 'ENCHAPADA', descripcion: 'COZ COZ ENCHAPADA MARA' }),
  producto({ modelo: 'COZ COZ', madera: 'CEDRO', tipo: 'ENCHAPADA', descripcion: 'COZ COZ ENCHAPADA CEDRO' }),
  producto({ modelo: 'RANCO', madera: 'RAULÍ', descripcion: 'RANCO RAULÍ' }),
  producto({ modelo: 'HUILO HUILO', madera: 'LENGA', descripcion: 'HUILO HUILO LENGA' }),
  producto({ modelo: 'X', madera: 'ALAMO', descripcion: 'X ALAMO' }),
  producto({ modelo: 'MARCO', familia: 'MARCO', madera: 'PINO FINGER', tipo: 'SET DE MARCO', descripcion: 'SET MARCO PINO FINGER ENCHAPADO MARA' }),
  producto({ modelo: 'MARCO', familia: 'MARCO', madera: 'PINO FINGER', descripcion: 'SET MARCO PINO FINGER SIN ENCHAPE' }),
  producto({ modelo: 'MARCO', familia: 'MARCO', madera: 'PINO  FINGER', descripcion: 'MARCO FINGER DESNUDO ENCHAPADO' }),
  producto({ modelo: 'MARCO', familia: 'MARCO', madera: 'OREGÓN', descripcion: 'MARCO OREGÓN 2X4' }),
  producto({ modelo: 'MARCO', familia: 'MARCO', madera: 'RAULI', descripcion: 'MARCO RAULI 2X4' }),
  producto({ modelo: 'MARCO', familia: 'MARCO', madera: 'LENGA', descripcion: 'MARCO PREPINTADO LENGA' }),
  producto({ modelo: 'GUARDAPOLVO', familia: 'MOLDURA', madera: 'PINO FINGER', descripcion: 'GUARDAPOLVO FINGER' }),
  producto({ modelo: 'PIEZA T', familia: 'PIEZAS_T', madera: 'CEDRO', descripcion: 'PIEZA T CEDRO' }),
  producto({ modelo: 'Instalación', familia: 'OTRO' as Producto['familia'], madera: '', descripcion: 'Instalación' }),
];
export const PENDIENTES = {
  solicitudes: [
    solicitud({ modelo: 'HUILO HUILO', madera: 'PINO OREGON', ancho: 0.8, alto: 2.1 }),
    solicitud({ modelo: 'HUILO HUILO', madera: null, ancho: 0.8, alto: 2.1 }),
    solicitud({ modelo: 'MARCO', madera: 'PINO OREGON', medida: null, alto: 2.1 }),
    solicitud({ modelo: 'HUILO HUILO', madera: null, ancho: 0.8, alto: 2.1 }),
    solicitud({ modelo: 'RANKO', madera: 'RAULI' }),
    solicitud({ modelo: 'MOLCO', madera: 'PINO OREGON', ancho: 1.6, alto: 2.1 }),
    solicitud({ modelo: 'MARCO', madera: 'LENGA', medida: '2X4', alto: 7 }),
    solicitud({ modelo: 'HUILO HUILO', madera: 'PINO OREGON', ancho: 2.1, alto: 0.8 }),
    solicitud({ modelo: 'HUILO HUILO', madera: 'PINO OREGON', ancho: 0.8, alto: 2.1, precioUnitario: 1000, descuento: { tipo: 'porcentaje', valor: 90 } }),
    solicitud({ modelo: 'XYZ', madera: 'PINO OREGON', cantidad: 0 }),
    solicitud({ modelo: 'MARCO', madera: 'PINO OREGON', medida: '2X4', alto: 2.25 }),
    solicitud({ modelo: 'CALAFQUEN', madera: 'PINO OREGON', ancho: null, alto: 2.1 }),
  ],
  incompletos: [
    { indice: 1, pregunta: '¿Qué madera necesitas para Huilo Huilo? Opciones: Pino Oregon, Lenga, Rauli.', rechazo: { tipo: 'faltan_datos', campos: ['madera'], disponibles: { madera: ['PINO OREGON', 'LENGA', 'RAULI'] } } },
    { indice: 3, pregunta: '¿Qué madera necesitas para Huilo Huilo? Opciones: Pino Oregon, Lenga, Rauli.', rechazo: { tipo: 'faltan_datos', campos: ['madera'], disponibles: { madera: ['PINO OREGON', 'LENGA', 'RAULI'] } } },
    { indice: 2, pregunta: '¿Qué sección o escuadría necesitas para Marco? Opciones: 2X4, 2X5.', rechazo: { tipo: 'faltan_datos', campos: ['medida', 'cantidad'], disponibles: { medida: ['2X4', '2X5'] } } },
    { indice: 4, pregunta: '¿Te refieres a Ranco? Confírmalo para cotizar.', rechazo: { tipo: 'modelo_posible', valor: 'RANKO', sugerido: 'RANCO', disponibles: [], familia: 'PUERTA' } },
    { indice: 5, pregunta: 'Molco no viene en 1,60 m de ancho. Se cotizan anchos entre 0,60 y 1,00 m.', rechazo: { tipo: 'medida_no_disponible', familia: 'PUERTA', campo: 'ancho', valor: 1.6, disponibles: ['0,6 A 0,65', '0,9 A 1'], rango: { min: 0.6, max: 1 } } },
    { indice: 6, pregunta: 'No entendí la medida 7 de alto o largo para Marco.', rechazo: { tipo: 'medida_implausible', campo: 'alto', valor: 7, disponibles: ['0,3 a 6 m'], familia: 'MARCO' } },
    { indice: 7, pregunta: 'Huilo Huilo quedó con 2,10 m de ancho…', rechazo: { tipo: 'medidas_invertidas', ancho: 2.1, alto: 0.8, disponibles: [], familia: 'PUERTA' } },
    { indice: 8, pregunta: 'El precio $1.000 queda fuera del rango.', rechazo: { tipo: 'faltan_datos', campos: ['precio'], disponibles: {} } },
    { indice: 9, pregunta: 'No encontré el modelo “XYZ” en puertas sólidas. Modelos disponibles: Huilo Huilo, Ranco.', rechazo: { tipo: 'modelo_desconocido', valor: 'XYZ', disponibles: ['HUILO HUILO', 'RANCO'] } },
    { indice: 10, pregunta: 'Marco no viene en 2,25 m de alto o largo. Opciones disponibles: 2,1, 2,4.', rechazo: { tipo: 'medida_no_disponible', familia: 'MARCO', campo: 'alto', valor: 2.25, disponibles: ['2.1', '2.4'] } },
    { indice: 11, pregunta: '¿Qué ancho necesitas para Calafquen? Opciones: 0,8 A 0,85, 0,9 A 0,95.', rechazo: { tipo: 'faltan_datos', campos: ['ancho'], disponibles: { ancho: ['0,8 A 0,85', '0,9 A 0,95'] } } },
  ],
};

export const FECHAS = [
  '2026-01-12',
  '2026-09-12T03:00:00.000Z',
  '2026-12-31T23:30:00.000Z',
  '2026-06-01T04:30:00Z',
  '2026-04-05T02:59:00.000Z',
  '2026-11-17T15:45:12.345Z',
];
export const CIFRAS = ['45,990', '45,99', '1.5', '350.00', '1490.00', '1.234.567', '1.234,5', '1,234.5', 'abc', '', '12 345', '1,2,3', '15000', '0,5'];
export const MEDIDAS: [string, string, 'ancho' | 'alto'][] = [
  ['80', 'PUERTA', 'ancho'],
  ['0,80', 'PUERTA', 'ancho'],
  ['0.80', 'PUERTA', 'ancho'],
  ['80 cm', 'PUERTA', 'ancho'],
  ['800 mm', 'PUERTA', 'ancho'],
  ['2100 mm', 'PUERTA', 'alto'],
  ['2.100 mm', 'PUERTA', 'alto'],
  ['2,1', 'PUERTA', 'alto'],
  ['210 cms', 'PUERTA', 'alto'],
  ['3,6 m', 'MARCO', 'alto'],
  ['360', 'MARCO', 'alto'],
  ['3600 mm', 'MOLDURA', 'alto'],
  ['4', 'PUERTA', 'alto'],
  ['4', 'MARCO', 'alto'],
  ['abc', 'PUERTA', 'alto'],
  ['', 'PUERTA', 'alto'],
  ['1 metro', 'PUERTA', 'alto'],
  ['2,10 mts.', 'PUERTA', 'alto'],
  ['0,2', 'PUERTA', 'ancho'],
  ['2 pulgadas', 'PUERTA', 'alto'],
  ['500', 'PUERTA', 'ancho'],
];
export const RUTS = ['12345678-5', '12.345.678-5', '123456785', '1-9', '11.111.111-1', '12345678-K', '7.123.456-k', '0012345678-5', 'abc', '76.086.428-5', '9.999.999-3'];
export const NOMBRES = [
  'HUILO HUILO PINO OREGON 0,80 A 0,85 MT X 2,1 MT',
  'MARCO RAULI 2X4 PULG KIT',
  '3 × HUILO HUILO PINO OREGON 0,8 A 0,85 MT X 2,1 MT, MARCO PINO OREGON 2X4 PULG KIT (sin cantidad)',
  'Puerta especial a mano',
  'MOLDURA DE PINO EN 3 MT',
  'RANCO RAULI 0,90 A 0,95 MT X 2 A 2,4 MT',
  'PIEZA T DEL SUR CON LENGA',
];
export const SERIE = { ultimo: 323, siguiente: 324, tope: 1323 };
export const NUMERACION: NumeracionDocumentos = {
  ...SERIE,
  notas: { panguipulli: { ultimo: 577, siguiente: 578, tope: 1577 } },
};
export const TRAMOS = [
  { desdePuertas: 10, porcentaje: 5 },
  { desdePuertas: 20, porcentaje: 7.5 },
];
export const EDITABLE_VACIO = { razonSocial: '', rut: '', giro: '', direccion: '', comuna: '', correo: '' };
export const RECEPTOR_VACIO = { razonSocial: null, rut: null, giro: null, direccion: null, comuna: null, correo: null };
export const RECEPTOR_LINGUE = { razonSocial: 'Lingue SpA', rut: '76.543.210-3', giro: 'Obras', direccion: 'Camino 4', comuna: 'Pucón', correo: 'f@lingue.cl' };
export const REGISTRO: ClienteRegistrado = {
  id: 'c1', nombre: 'Constructora Lingue', rut: '76.543.210-3', giro: 'Construcción', telefono: null,
  direccion: 'Av. Sur 1', comuna: 'Temuco', correo: 'contacto@lingue.cl', notas: null, documentoHabitual: null,
  receptorFacturacion: null, creado: '', actualizado: '', creadoPor: null, actualizadoPor: null,
};
export const RECEPTORES = [
  { razonSocial: 'Constructora Sur SpA', rut: '76086428-5', giro: 'Construcción', direccion: 'Av. 1', comuna: 'Temuco', correo: 'a@b.cl' },
  { razonSocial: ' ', rut: '1-2', giro: null, direccion: 'x', comuna: null, correo: null },
  null,
];

// Despachos: la facturación, el despacho y las notas de una fila, para los textos de la tarjeta.
const FAC = { estado: 'pendiente' as const, documento: null, receptor: null, tipo: null, identificadorExterno: null };
export const FACTURACIONES_DESPACHO: FilaDespacho['facturacion'][] = [
  FAC,
  { ...FAC, documento: 'boleta' },
  { ...FAC, documento: 'factura', receptor: RECEPTOR_LINGUE },
  { ...FAC, documento: 'factura' },
  { ...FAC, documento: 'factura', receptor: { ...RECEPTOR_VACIO, rut: '76.543.210-3', comuna: 'Pucón' } },
  { ...FAC, documento: 'boleta', receptor: RECEPTOR_LINGUE },
  { ...FAC, estado: 'facturada', documento: 'factura', receptor: RECEPTOR_LINGUE, tipo: 'factura', identificadorExterno: '1234' },
  { ...FAC, estado: 'facturada', tipo: 'boleta', identificadorExterno: '' },
  { ...FAC, estado: 'facturada' },
];
const DESP: DespachoFila = {
  direccion: null, transporte: null, entregaComprometida: null, destino: null, valor: null,
  fechaProgramada: null, guia: null, seguimiento: null, fechaSalida: null,
};
export const DESPACHOS_FILA: DespachoFila[] = [
  DESP,
  { ...DESP, fechaProgramada: '2026-12-09' },
  { ...DESP, fechaProgramada: '2026-12-09', fechaSalida: '2026-12-01T18:30:00.000Z' },
  { ...DESP, fechaSalida: '2026-12-02T02:00:00.000Z' },
  { ...DESP, fechaSalida: '2026-06-30T23:59:00.000Z' },
  { ...DESP, direccion: 'Los Robles 1', destino: 'Temuco' },
  { ...DESP, destino: 'Temuco', entregaComprometida: 'Antes del 20-12' },
  { ...DESP, entregaComprometida: 'Primera semana de enero' },
];
export const NOTAS_FILA: Pick<NotaDespacho, 'numero' | 'fabrica'>[] = [
  { numero: 577, fabrica: 'panguipulli' },
  { numero: 59, fabrica: 'santiago' },
  { numero: 12, fabrica: null },
];
