import {
  anticipoMinimo,
  etapaProduccion,
  fabricaDeNota,
  numeroNota,
  ordenarNotas,
  sinTransportista,
  type Despacho,
  type EstadoOperativo,
  type EtapaProduccion,
  type Fabrica,
  type Facturacion,
  type ReceptorFacturacion,
  type TipoDocumentoTributario,
} from './estado';
import { faltanDatosFactura } from './facturacion';
import { pesos } from './precios';
import { fechaChilena, fechaLocal } from './vigencia';

// Despachos: la etapa de un pedido (cotización aprobada con nota de pedido) en cinco pasos, lo que falta para el
// siguiente, sus indicadores y la acción principal. El servidor la calcula al armar cada fila de /api/despachos; la
// web y la app solo dibujan lo que reciben (no hay copia de esta regla en Kotlin).

export const PASOS_DESPACHO = ['nota', 'produccion', 'lista', 'despachada', 'completada'] as const;
export type ClavePasoDespacho = (typeof PASOS_DESPACHO)[number];
export const etiquetaPasoDespacho: Record<ClavePasoDespacho, string> = {
  nota: 'Nota de pedido',
  produccion: 'Producción',
  lista: 'Lista para despacho',
  despachada: 'Despachada',
  completada: 'Completada',
};
/** Etapas por las que se filtra: el paso en curso (el primero nunca lo es: el pedido ya tiene nota). */
export type FiltroEtapa = Exclude<ClavePasoDespacho, 'nota'>;
export const ETAPAS_FILTRO: readonly FiltroEtapa[] = ['produccion', 'lista', 'despachada', 'completada'];
export type EstadoPasoDespacho = 'hecho' | 'actual' | 'pendiente';
export type IndicadorDespacho = 'atrasado' | 'sin_guia' | 'por_facturar' | 'sin_datos_facturacion';
export const etiquetaIndicador: Record<IndicadorDespacho, string> = {
  atrasado: 'Atrasado',
  sin_guia: 'Sin guía',
  por_facturar: 'Por facturar',
  sin_datos_facturacion: 'Sin datos de facturación',
};

export type PasoAccionDespacho =
  | 'iniciar_produccion'
  | 'produccion_terminada'
  | 'pago'
  | 'lista_despacho'
  | 'despachada'
  | 'completada';
/** Marcador de la confirmación de «Registrar despacho»: la interfaz lo cambia por lo escrito en el formulario. */
export const MARCA_TRANSPORTISTA = '{transportista}';
export interface AccionDespacho {
  paso: PasoAccionDespacho;
  /** Solo al iniciar o terminar la producción de una fábrica. */
  fabrica: Fabrica | null;
  etiqueta: string;
  /** Título y cuerpo de la confirmación; null en «pago», que abre la cotización. */
  titulo: string | null;
  confirmacion: string | null;
}
export interface EtapaDespacho {
  pasos: EstadoPasoDespacho[];
  /** Índice del paso en curso (1-4); 5 si todo está hecho. */
  actual: number;
  clave: FiltroEtapa;
  etiqueta: string;
  falta: string;
  indicadores: IndicadorDespacho[];
  accion: AccionDespacho | null;
}
export interface NotaEtapa {
  numero: number;
  fabrica: Fabrica | null;
  anulada: boolean;
  inicioProduccion: string | null;
  terminoProduccion: string | null;
}
export interface DatosEtapa {
  estadoOperativo: EstadoOperativo;
  notas: NotaEtapa[];
  total: number;
  pagado: number;
  despacho: Despacho | null;
  facturacion: Pick<Facturacion, 'estado' | 'documento' | 'receptor'> | null;
  /** Instante del evento «completada» (ISO), si lo hubo. */
  completada: string | null;
}

const DESDE_LISTA = new Set<EstadoOperativo>(['lista_despacho', 'despachada', 'completada']);
const DESPACHADOS = new Set<EstadoOperativo>(['despachada', 'completada']);
const PRODUCCION_HECHA = new Set<EstadoOperativo>(['saldo_pendiente', 'pagada', ...DESDE_LISTA]);

/** Paso en curso según el estado operativo; sirve para filtrar y contar en SQL. */
export const clavePorEstado: Record<EstadoOperativo, FiltroEtapa> = {
  sin_pedido: 'produccion',
  anticipo_pagado: 'produccion',
  pedido_generado: 'produccion',
  en_produccion: 'produccion',
  saldo_pendiente: 'lista',
  pagada: 'lista',
  lista_despacho: 'despachada',
  despachada: 'completada',
  completada: 'completada',
};

/** «09-12» de una fecha YYYY-MM-DD o de un instante ISO (en Chile). */
export const diaMes = (fecha: string) =>
  fechaChilena(/^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : fechaLocal(fecha)).slice(0, 5);
/** «09-12-2026» de una fecha YYYY-MM-DD o de un instante ISO (en Chile). */
export const diaMesAnio = (fecha: string) =>
  fechaChilena(/^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : fechaLocal(fecha));

/** «Panguipulli», «Panguipulli y Santiago». */
const nombres = (notas: Pick<NotaEtapa, 'fabrica'>[]) => {
  const textos = notas.map((n) => fabricaDeNota({ fabrica: n.fabrica ?? undefined }));
  return textos.length > 1 ? `${textos.slice(0, -1).join(', ')} y ${textos.at(-1)}` : (textos[0] ?? '');
};

const etapaNota = (n: NotaEtapa): EtapaProduccion => etapaProduccion(n);

function textoProduccion(d: DatosEtapa, vigentes: NotaEtapa[]) {
  const anticipo = anticipoMinimo(d.total);
  if (d.pagado < anticipo) return `Falta pagar el anticipo: ${pesos(anticipo - d.pagado)}.`;
  const terminadas = vigentes.filter((n) => etapaNota(n) === 'terminada');
  const faltan = vigentes.filter((n) => etapaNota(n) !== 'terminada');
  if (terminadas.length && faltan.length)
    return `${nombres(terminadas)} ${terminadas.length > 1 ? 'terminaron' : 'terminó'}; ${faltan.length > 1 ? 'faltan' : 'falta'} ${nombres(faltan)}.`;
  const sinIniciar = vigentes.filter((n) => etapaNota(n) === 'pendiente');
  // Un pedido «En producción» sin fechas por nota (anterior a llevarlas) ya está en fábrica.
  if (d.estadoOperativo === 'en_produccion' && sinIniciar.length === vigentes.length)
    return `En producción en ${nombres(vigentes)}.`;
  if (sinIniciar.length)
    return `Falta que ${nombres(sinIniciar)} ${sinIniciar.length > 1 ? 'inicien' : 'inicie'} la producción.`;
  const desde = vigentes.map((n) => n.inicioProduccion!).sort()[0];
  return `En producción en ${nombres(vigentes)} desde el ${diaMes(desde)}.`;
}

function textoDespacho(d: DatosEtapa, hoy: string) {
  const programada = d.despacho?.fechaProgramada ?? null;
  if (programada && programada < hoy) return `Atrasado: debía salir el ${diaMes(programada)}.`;
  if (sinTransportista(d.despacho?.transporte)) return 'Falta indicar el transportista.';
  if (!programada) return 'Falta programar la fecha de salida.';
  return `Sale el ${diaMes(programada)} por ${d.despacho!.transporte!.trim()}.`;
}

function accionProduccion(d: DatosEtapa, vigentes: NotaEtapa[]): AccionDespacho {
  if (d.pagado < anticipoMinimo(d.total)) return accionPago();
  const varias = vigentes.length > 1;
  const pendiente = vigentes.find((n) => etapaNota(n) === 'pendiente');
  // Un pedido «En producción» sin fechas por nota termina en todas sus notas (como en el servidor).
  const antiguo = d.estadoOperativo === 'en_produccion' && vigentes.every((n) => !n.inicioProduccion);
  if (pendiente && !antiguo) {
    const fabrica = fabricaDeNota({ fabrica: pendiente.fabrica ?? undefined });
    return {
      paso: 'iniciar_produccion',
      fabrica: pendiente.fabrica,
      etiqueta: `Iniciar producción en ${fabrica}`,
      titulo: `¿Iniciar producción en ${fabrica}?`,
      confirmacion: varias
        ? `La nota de pedido ${numeroNota({ numero: pendiente.numero, fabrica: pendiente.fabrica ?? undefined })} pasa a «En producción»: queda registrado que el pedido entró a la fábrica de ${fabrica}.`
        : 'La operación pasa a «En producción»: queda registrado que el pedido entró a fábrica.',
    };
  }
  const enCurso = antiguo ? (vigentes[0] ?? null) : (vigentes.find((n) => etapaNota(n) === 'en_produccion') ?? null);
  const fabrica = enCurso ? fabricaDeNota({ fabrica: enCurso.fabrica ?? undefined }) : 'la fábrica';
  const ultima = antiguo || vigentes.every((n) => n === enCurso || etapaNota(n) === 'terminada');
  const saldo = d.total - d.pagado;
  return {
    paso: 'produccion_terminada',
    fabrica: antiguo ? null : (enCurso?.fabrica ?? null),
    etiqueta: `Marcar producción terminada en ${fabrica}`,
    titulo: `¿Producción terminada en ${fabrica}?`,
    confirmacion: !ultima
      ? `Queda registrado que ${fabrica} terminó su parte. El pedido pasa a despacho cuando terminen todas las fábricas.`
      : saldo > 0
        ? `Queda registrado que fábrica terminó el pedido; faltan ${pesos(saldo)} para poder despacharlo.`
        : 'Queda registrado que fábrica terminó el pedido; ya está pagado y puede prepararse el despacho.',
  };
}

const accionPago = (): AccionDespacho => ({
  paso: 'pago',
  fabrica: null,
  etiqueta: 'Registrar pago',
  titulo: null,
  confirmacion: null,
});

function indicadores(d: DatosEtapa, hoy: string): IndicadorDespacho[] {
  const r: IndicadorDespacho[] = [];
  const programada = d.despacho?.fechaProgramada ?? null;
  if (programada && programada < hoy && !d.despacho?.fechaSalida && !DESPACHADOS.has(d.estadoOperativo))
    r.push('atrasado');
  if (DESDE_LISTA.has(d.estadoOperativo) && !d.despacho?.guia) r.push('sin_guia');
  if (DESPACHADOS.has(d.estadoOperativo) && d.facturacion?.estado !== 'facturada') r.push('por_facturar');
  if (d.facturacion?.documento === 'factura' && faltanDatosFactura(d.facturacion.receptor).length)
    r.push('sin_datos_facturacion');
  return r;
}

/**
 * Etapa de un pedido en cinco pasos: Nota de pedido · Producción · Lista para despacho · Despachada · Completada.
 * `hoy` es el día en Chile (YYYY-MM-DD): se inyecta para probar los atrasos.
 */
export function etapaDespacho(d: DatosEtapa, hoy: string): EtapaDespacho {
  const vigentes = ordenarNotas(d.notas.filter((n) => !n.anulada).map((n) => ({ ...n, fabrica: n.fabrica ?? undefined }))).map(
    (n) => ({ ...n, fabrica: n.fabrica ?? null }),
  );
  const estado = d.estadoOperativo;
  const hechos = [
    true,
    PRODUCCION_HECHA.has(estado) || (vigentes.length > 0 && vigentes.every((n) => n.terminoProduccion)),
    DESDE_LISTA.has(estado),
    DESPACHADOS.has(estado),
    estado === 'completada',
  ];
  const actual = hechos.findIndex((h) => !h);
  const indice = actual === -1 ? PASOS_DESPACHO.length : actual;
  const pasos = hechos.map((h, i): EstadoPasoDespacho => (h ? 'hecho' : i === indice ? 'actual' : 'pendiente'));
  const saldo = Math.max(0, d.total - d.pagado);
  const transportista = d.despacho?.transporte?.trim() ?? '';
  let falta: string;
  let accion: AccionDespacho | null;
  switch (indice) {
    case 1:
      falta = textoProduccion(d, vigentes);
      accion = accionProduccion(d, vigentes);
      break;
    case 2:
      falta = saldo > 0 ? `Falta pagar el saldo: ${pesos(saldo)}.` : 'Falta marcarlo listo para despacho.';
      accion =
        saldo > 0
          ? accionPago()
          : {
              paso: 'lista_despacho',
              fabrica: null,
              etiqueta: 'Marcar lista para despacho',
              titulo: '¿Lista para despacho?',
              confirmacion: 'El pedido queda «Lista para despacho» y desde ahí sus pagos ya no se pueden anular.',
            };
      break;
    case 3:
      falta = textoDespacho(d, hoy);
      accion = {
        paso: 'despachada',
        fabrica: null,
        etiqueta: 'Registrar despacho',
        titulo: '¿Registrar el despacho?',
        confirmacion: `Queda registrada la salida con ${MARCA_TRANSPORTISTA}; los datos de despacho ya no se podrán editar.`,
      };
      break;
    case 4: {
      const salida = d.despacho?.fechaSalida;
      falta = salida
        ? `Salió el ${diaMes(salida)} por ${transportista}. Falta confirmar la entrega.`
        : `Salió por ${transportista}. Falta confirmar la entrega.`;
      accion = {
        paso: 'completada',
        fabrica: null,
        etiqueta: 'Marcar como completada',
        titulo: '¿Completar la operación?',
        confirmacion: 'La operación queda «Completada»; solo faltará registrar la facturación si aún no está.',
      };
      break;
    }
    default:
      falta = d.completada ? `Completada el ${diaMes(d.completada)}.` : 'Completada.';
      accion = null;
  }
  const clave: FiltroEtapa = indice >= PASOS_DESPACHO.length ? 'completada' : (PASOS_DESPACHO[indice] as FiltroEtapa);
  return {
    pasos,
    actual: indice,
    clave,
    etiqueta: etiquetaPasoDespacho[clave],
    falta,
    indicadores: indicadores(d, hoy),
    accion,
  };
}

// ——— Filas del listado ———

export interface NotaDespacho {
  numero: number;
  fabrica: Fabrica | null;
  pdf: string;
  fecha: string;
  etapa: EtapaProduccion;
  inicioProduccion: string | null;
  terminoProduccion: string | null;
}
/** El despacho del pedido con todos sus campos (null los que faltan). */
export interface DespachoFila {
  direccion: string | null;
  transporte: string | null;
  entregaComprometida: string | null;
  destino: string | null;
  valor: number | null;
  fechaProgramada: string | null;
  guia: string | null;
  seguimiento: string | null;
  fechaSalida: string | null;
}
export interface FilaDespacho {
  id: string;
  numero: number | null;
  actualizada: string;
  cliente: { nombre: string | null; rut: string | null; telefono: string | null };
  /** Solo las vigentes, en el orden de las fábricas. */
  notas: NotaDespacho[];
  despacho: DespachoFila;
  facturacion: {
    estado: 'pendiente' | 'facturada';
    documento: TipoDocumentoTributario | null;
    receptor: ReceptorFacturacion | null;
    tipo: TipoDocumentoTributario | null;
    identificadorExterno: string | null;
  };
  montos: { total: number; pagado: number; saldo: number };
  estadoOperativo: EstadoOperativo;
  /** Instante de la aprobación (ISO). */
  aprobada: string | null;
  /** Instante del evento «completada» (ISO). */
  completada: string | null;
  etapa: EtapaDespacho;
}
export const ORDENES_DESPACHOS = [
  'prioridad',
  'pedido',
  '-pedido',
  'cliente',
  '-cliente',
  'salida',
  '-salida',
  'etapa',
  '-etapa',
] as const;
export type OrdenDespachos = (typeof ORDENES_DESPACHOS)[number];
export interface FiltrosDespachos {
  q?: string;
  etapa?: FiltroEtapa[];
  fabrica?: Fabrica;
  transportista?: string;
  desde?: string;
  hasta?: string;
  atrasados?: boolean;
  sinGuia?: boolean;
  porFacturar?: boolean;
  completados?: boolean;
  orden?: OrdenDespachos;
  pagina?: number;
  porPagina?: number;
  id?: string;
}
export const POR_PAGINA_DESPACHOS = 50;
export interface RespuestaDespachos {
  filas: FilaDespacho[];
  total: number;
  pagina: number;
  porPagina: number;
  /** Pedidos por etapa con todos los filtros salvo la etapa. */
  conteos: Record<FiltroEtapa, number>;
}

/** «Boleta», «Factura · Razón social · RUT», «Sin definir». */
export function textoFacturacionFila(f: FilaDespacho['facturacion']) {
  if (f.documento === 'boleta') return 'Boleta';
  if (f.documento === 'factura')
    return ['Factura', f.receptor?.razonSocial, f.receptor?.rut].filter(Boolean).join(' · ');
  return 'Sin definir';
}
/** «Facturada N° 123» o «Facturada»; null si sigue pendiente. */
export const textoFacturada = (f: FilaDespacho['facturacion']) =>
  f.estado === 'facturada' ? `Facturada${f.identificadorExterno ? ` N° ${f.identificadorExterno}` : ''}` : null;
/** Dirección y comuna del receptor de la factura («Camino 4, Pucón»); vacío si no es factura. */
export const lugarReceptorFila = (f: FilaDespacho['facturacion']) =>
  f.documento === 'factura' ? [f.receptor?.direccion, f.receptor?.comuna].filter(Boolean).join(', ') : '';
/** Lo que va bajo la dirección de despacho: «destino · entrega comprometida». */
export const textoBajoDespacho = (d: Pick<DespachoFila, 'destino' | 'entregaComprometida'>) =>
  [d.destino, d.entregaComprometida].filter(Boolean).join(' · ');
/** «Salió 02-12-2026», «Sale 09-12-2026» o «—». */
export function textoSalida(d: DespachoFila) {
  if (d.fechaSalida) return `Salió ${diaMesAnio(d.fechaSalida)}`;
  if (d.fechaProgramada) return `Sale ${diaMesAnio(d.fechaProgramada)}`;
  return '—';
}
/** «NP 577 · Panguipulli». */
export const textoNotaFila = (n: Pick<NotaDespacho, 'numero' | 'fabrica'>) =>
  `NP ${n.numero}${n.fabrica ? ` · ${fabricaDeNota({ fabrica: n.fabrica })}` : ''}`;
