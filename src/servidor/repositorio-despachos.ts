import type Database from 'better-sqlite3';
import {
  clavePorEstado,
  ETAPAS_FILTRO,
  etapaDespacho,
  POR_PAGINA_DESPACHOS,
  type FilaDespacho,
  type FiltroEtapa,
  type FiltrosDespachos,
  type NotaDespacho,
  type OrdenDespachos,
  type RespuestaDespachos,
} from '../negocio/despachos';
import {
  etapaProduccion,
  ordenarNotas,
  type EstadoOperativo,
  type Fabrica,
  type TipoDocumentoTributario,
} from '../negocio/estado';
import { fechaLocal } from '../negocio/vigencia';
import { receptorDesdeFila } from './almacen';
import { normalizarTexto } from './busqueda';
import { despachoDesdeFila, type ColumnasDespacho } from './despacho-bd';

// Despachos (GET /api/despachos): una fila por pedido, es decir, por cotización aprobada con al menos una nota de
// pedido vigente. Filtra, ordena, pagina y cuenta en SQL; la etapa de cada fila la arma `etapaDespacho`. Dos
// consultas por página (las filas y sus notas) más el total y los conteos por etapa: nunca una por fila.

type FilaSql = ColumnasDespacho & {
  id: string;
  numero: number | null;
  actualizada: string;
  cliente_nombre: string | null;
  cliente_rut: string | null;
  cliente_telefono: string | null;
  facturacion_estado: 'pendiente' | 'facturada' | null;
  facturacion_documento: TipoDocumentoTributario | null;
  facturacion_razon_social: string | null;
  facturacion_rut: string | null;
  facturacion_giro: string | null;
  facturacion_direccion: string | null;
  facturacion_comuna: string | null;
  facturacion_correo: string | null;
  facturacion_tipo: TipoDocumentoTributario | null;
  facturacion_id_externo: string | null;
  eo: EstadoOperativo;
  total: number;
  pagado: number;
  aprobada: string | null;
  completada: string | null;
};
type NotaSql = {
  cotizacion_id: string;
  numero: number;
  fabrica: Fabrica | null;
  pdf: string;
  fecha: string;
  inicio_produccion: string | null;
  termino_produccion: string | null;
};

// Funciones de SQLite para buscar sin tildes ni mayúsculas (como el historial) y comparar días en hora de Chile.
const conFunciones = new WeakSet<Database.Database>();
function registrarFunciones(db: Database.Database) {
  if (conFunciones.has(db)) return;
  const texto = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
  db.function('despachos_normalizar', { deterministic: true }, (v: unknown) => normalizarTexto(texto(v)));
  db.function('despachos_minusculas', { deterministic: true }, (v: unknown) =>
    texto(v).replace(/\s+/g, ' ').trim().toLocaleLowerCase('es-CL'),
  );
  db.function('despachos_dia', { deterministic: true }, (v: unknown) => (v ? fechaLocal(texto(v)) : null));
  conFunciones.add(db);
}

/** Estado operativo como lo lee el almacén: el antiguo «produccion_terminada» es «En producción». */
const EO = `CASE WHEN c.estado_operativo = 'produccion_terminada' THEN 'en_produccion'
  ELSE COALESCE(c.estado_operativo, 'pedido_generado') END`;
/** Clave del paso en curso (`clavePorEstado`) y su orden para «Ordenar por etapa». */
const CLAVE = `(CASE p.eo ${Object.entries(clavePorEstado)
  .map(([estado, clave]) => `WHEN '${estado}' THEN '${clave}'`)
  .join(' ')} END)`;
const ORDEN_ETAPA = `(CASE ${CLAVE} ${ETAPAS_FILTRO.map((e, i) => `WHEN '${e}' THEN ${i}`).join(' ')} END)`;
/** Lo que busca «Buscar»: N° de cotización y de notas vigentes, cliente, RUT (también compacto), dirección y guía. */
const TEXTO = `despachos_normalizar(COALESCE(c.numero, '') || ' ' || COALESCE(c.cliente_nombre, '') || ' ' ||
  COALESCE(c.cliente_rut, '') || ' ' || REPLACE(REPLACE(COALESCE(c.cliente_rut, ''), '.', ''), '-', '') || ' ' ||
  COALESCE(c.despacho_direccion, '') || ' ' || COALESCE(c.despacho_guia, '') || ' ' ||
  COALESCE((SELECT group_concat(n.numero, ' ') FROM notas_pedido n WHERE n.cotizacion_id = c.id AND n.anulada = 0), ''))`;
const PEDIDOS = `(
  SELECT c.*, ${EO} AS eo, ${TEXTO} AS texto FROM cotizaciones c
  WHERE c.estado = 'aprobada'
    AND EXISTS (SELECT 1 FROM notas_pedido n WHERE n.cotizacion_id = c.id AND n.anulada = 0)
) p`;
const ATRASADO = `(p.despacho_fecha_programada < @hoy AND p.despacho_fecha_salida IS NULL
  AND p.eo NOT IN ('despachada', 'completada'))`;
const APROBADA = `COALESCE(p.fecha_aprobacion,
  (SELECT e.fecha FROM eventos e WHERE e.cotizacion_id = p.id AND e.tipo = 'aprobada' ORDER BY e.id DESC LIMIT 1))`;
const SALIDA = `COALESCE(despachos_dia(p.despacho_fecha_salida), p.despacho_fecha_programada)`;
// Atrasados primero, después la fecha programada (vacías al final), la aprobación más antigua y el número.
const PRIORIDAD = `atrasado DESC, p.despacho_fecha_programada IS NULL, p.despacho_fecha_programada,
  aprobada IS NULL, aprobada, p.numero, p.id`;
const ORDENES: Record<OrdenDespachos, string> = {
  prioridad: PRIORIDAD,
  pedido: 'p.numero, p.id',
  '-pedido': 'p.numero DESC, p.id DESC',
  cliente: `p.cliente_nombre_normalizado, ${PRIORIDAD}`,
  '-cliente': `p.cliente_nombre_normalizado DESC, ${PRIORIDAD}`,
  salida: `salida IS NULL, salida, ${PRIORIDAD}`,
  '-salida': `salida IS NULL, salida DESC, ${PRIORIDAD}`,
  etapa: `${ORDEN_ETAPA}, ${PRIORIDAD}`,
  '-etapa': `${ORDEN_ETAPA} DESC, ${PRIORIDAD}`,
};

/** «N° 412», «nro 412» o «n412» buscan «412» (como `limpiarTermino` de la web y de la app). */
const sinPrefijoNumero = (s: string) => s.trim().replace(/^(?:n[°º]|nro\.?(?=\s*\d)|n(?=\s*\d))\s*/i, '');
const escaparLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Condiciones SQL de los filtros; con `id` solo esa fila (aunque esté completada). */
function condiciones(f: FiltrosDespachos, hoy: string) {
  const sql: string[] = [];
  const params: Record<string, unknown> = { hoy };
  if (f.id) {
    sql.push('p.id = @id');
    params.id = f.id;
    return { sql, params, etapas: [] as FiltroEtapa[] };
  }
  if (!f.completados) sql.push("p.eo <> 'completada'");
  normalizarTexto(sinPrefijoNumero(f.q ?? ''))
    .split(' ')
    .filter(Boolean)
    .slice(0, 8)
    .forEach((termino, i) => {
      sql.push(`p.texto LIKE @q${i} ESCAPE '\\'`);
      params[`q${i}`] = `%${escaparLike(termino)}%`;
    });
  if (f.fabrica) {
    sql.push('EXISTS (SELECT 1 FROM notas_pedido n WHERE n.cotizacion_id = p.id AND n.anulada = 0 AND n.fabrica = @fabrica)');
    params.fabrica = f.fabrica;
  }
  const transportista = f.transportista?.replace(/\s+/g, ' ').trim().toLocaleLowerCase('es-CL');
  if (transportista) {
    sql.push('despachos_minusculas(p.despacho_transporte) = @transportista');
    params.transportista = transportista;
  }
  if (f.desde) {
    sql.push('p.despacho_fecha_programada >= @desde');
    params.desde = f.desde;
  }
  if (f.hasta) {
    sql.push('p.despacho_fecha_programada <= @hasta');
    params.hasta = f.hasta;
  }
  if (f.atrasados) sql.push(ATRASADO);
  if (f.sinGuia) sql.push("p.eo IN ('lista_despacho', 'despachada', 'completada') AND COALESCE(p.despacho_guia, '') = ''");
  if (f.porFacturar)
    sql.push("p.eo IN ('despachada', 'completada') AND COALESCE(p.facturacion_estado, 'pendiente') <> 'facturada'");
  // Las claves van en el SQL: solo las conocidas.
  return { sql, params, etapas: ETAPAS_FILTRO.filter((e) => f.etapa?.includes(e)) };
}

const donde = (sql: string[]) => (sql.length ? `WHERE ${sql.join(' AND ')}` : '');

function armarFila(f: FilaSql, notas: NotaSql[], hoy: string): FilaDespacho {
  const vigentes: NotaDespacho[] = ordenarNotas(notas.map((n) => ({ ...n, fabrica: n.fabrica ?? undefined }))).map((n) => ({
    numero: n.numero,
    fabrica: n.fabrica ?? null,
    pdf: n.pdf,
    fecha: n.fecha,
    etapa: etapaProduccion({ inicioProduccion: n.inicio_produccion, terminoProduccion: n.termino_produccion }),
    inicioProduccion: n.inicio_produccion,
    terminoProduccion: n.termino_produccion,
  }));
  const receptor = receptorDesdeFila(f);
  const facturacion: FilaDespacho['facturacion'] = {
    estado: f.facturacion_estado ?? 'pendiente',
    documento: f.facturacion_documento,
    receptor,
    tipo: f.facturacion_tipo,
    identificadorExterno: f.facturacion_id_externo,
  };
  const pagado = f.pagado;
  return {
    id: f.id,
    numero: f.numero,
    actualizada: f.actualizada,
    cliente: { nombre: f.cliente_nombre, rut: f.cliente_rut, telefono: f.cliente_telefono },
    notas: vigentes,
    despacho: {
      direccion: f.despacho_direccion,
      transporte: f.despacho_transporte,
      entregaComprometida: f.despacho_entrega,
      destino: f.despacho_destino,
      valor: f.despacho_valor,
      fechaProgramada: f.despacho_fecha_programada,
      guia: f.despacho_guia,
      seguimiento: f.despacho_seguimiento,
      fechaSalida: f.despacho_fecha_salida,
    },
    facturacion,
    montos: { total: f.total, pagado, saldo: Math.max(0, f.total - pagado) },
    estadoOperativo: f.eo,
    aprobada: f.aprobada,
    completada: f.completada,
    etapa: etapaDespacho(
      {
        estadoOperativo: f.eo,
        notas: vigentes.map((n) => ({ ...n, anulada: false })),
        total: f.total,
        pagado,
        despacho: despachoDesdeFila(f),
        facturacion,
        completada: f.completada,
      },
      hoy,
    ),
  };
}

/** Sentencias de una página de Despachos y sus parámetros (las pruebas revisan su `EXPLAIN QUERY PLAN`). */
export function consultasDespachos(filtros: FiltrosDespachos, hoy: string) {
  const porPagina = Math.min(Math.max(Math.trunc(filtros.porPagina ?? POR_PAGINA_DESPACHOS), 1), 200);
  const pagina = Math.max(Math.trunc(filtros.pagina ?? 1), 1);
  const { sql, params, etapas } = condiciones(filtros, hoy);
  const conEtapa = etapas.length ? [...sql, `${CLAVE} IN (${etapas.map((e) => `'${e}'`).join(', ')})`] : sql;
  return {
    pagina,
    porPagina,
    params: { ...params, limite: porPagina, desplazamiento: (pagina - 1) * porPagina },
    conteos: `SELECT ${CLAVE} AS clave, COUNT(*) AS n FROM ${PEDIDOS} ${donde(sql)} GROUP BY clave`,
    /** Sin filtro de etapa el total es la suma de los conteos. */
    total: etapas.length ? `SELECT COUNT(*) AS n FROM ${PEDIDOS} ${donde(conEtapa)}` : null,
    filas: `SELECT p.id, p.numero, p.actualizada, p.cliente_nombre, p.cliente_rut, p.cliente_telefono,
        p.despacho_direccion, p.despacho_transporte, p.despacho_entrega, p.despacho_destino, p.despacho_valor,
        p.despacho_huella, p.despacho_fecha_programada, p.despacho_guia, p.despacho_seguimiento,
        p.despacho_fecha_salida, p.facturacion_estado, p.facturacion_documento, p.facturacion_razon_social,
        p.facturacion_rut, p.facturacion_giro, p.facturacion_direccion, p.facturacion_comuna, p.facturacion_correo,
        p.facturacion_tipo, p.facturacion_id_externo, p.eo,
        COALESCE((SELECT m.total FROM cotizacion_montos m WHERE m.cotizacion_id = p.id), 0) AS total,
        COALESCE((SELECT SUM(pg.monto) FROM pagos pg WHERE pg.cotizacion_id = p.id), 0) AS pagado,
        ${APROBADA} AS aprobada,
        CASE WHEN p.eo = 'completada' THEN (SELECT e.fecha FROM eventos e
          WHERE e.cotizacion_id = p.id AND e.tipo = 'completada' ORDER BY e.id DESC LIMIT 1) END AS completada,
        CASE WHEN ${ATRASADO} THEN 1 ELSE 0 END AS atrasado,
        ${SALIDA} AS salida
      FROM ${PEDIDOS} ${donde(conEtapa)}
      ORDER BY ${ORDENES[filtros.orden ?? 'prioridad'] ?? PRIORIDAD}
      LIMIT @limite OFFSET @desplazamiento`,
    notas: `SELECT cotizacion_id, numero, fabrica, pdf, fecha, inicio_produccion, termino_produccion FROM notas_pedido
      WHERE anulada = 0 AND cotizacion_id IN (SELECT value FROM json_each(@ids))`,
  };
}

/**
 * Pedidos de Despachos con los filtros, en el orden pedido (por omisión, la prioridad) y paginados. `hoy`
 * (YYYY-MM-DD, Chile) decide los atrasos; se inyecta en las pruebas. Con `id`, la fila de ese pedido o ninguna.
 */
export function listarDespachos(
  db: Database.Database,
  filtros: FiltrosDespachos = {},
  hoy = fechaLocal(new Date()),
): RespuestaDespachos {
  registrarFunciones(db);
  const c = consultasDespachos(filtros, hoy);
  return db.transaction((): RespuestaDespachos => {
    const conteos = Object.fromEntries(ETAPAS_FILTRO.map((e) => [e, 0])) as Record<FiltroEtapa, number>;
    for (const { clave, n } of db.prepare(c.conteos).all(c.params) as { clave: FiltroEtapa; n: number }[])
      conteos[clave] = n;
    const total = c.total
      ? (db.prepare(c.total).get(c.params) as { n: number }).n
      : Object.values(conteos).reduce((s, n) => s + n, 0);
    const filas = db.prepare(c.filas).all(c.params) as FilaSql[];
    const notas = new Map<string, NotaSql[]>();
    for (const n of db.prepare(c.notas).all({ ids: JSON.stringify(filas.map((f) => f.id)) }) as NotaSql[])
      notas.set(n.cotizacion_id, [...(notas.get(n.cotizacion_id) ?? []), n]);
    return {
      filas: filas.map((f) => armarFila(f, notas.get(f.id) ?? [], hoy)),
      total,
      pagina: c.pagina,
      porPagina: c.porPagina,
      conteos,
    };
  })();
}

export { registrarFunciones as registrarFuncionesDespachos };
