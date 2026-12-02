import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FiltrosDespachos } from '../src/negocio/despachos';
import type { Cotizacion } from '../src/negocio/estado';
import { consultasDespachos, listarDespachos, registrarFuncionesDespachos } from '../src/servidor/repositorio-despachos';
import { APROBACION, HOY, limpiar, preparar } from './despachos-preparar';

// Despachos (listado): qué pedidos entran, cada filtro, cada orden, la paginación, los conteos por etapa y la fila de
// un pedido, contra pedidos armados con el servicio (PLAN_DESPACHOS.md §2.3).

vi.mock('../src/servidor/pdf', () => ({
  prepararPdf: vi.fn(async () => {}),
  generarPdf: vi.fn(async () => {}),
  plantilla: vi.fn(async () => '<html/>'),
}));

let t: Awaited<ReturnType<typeof preparar>>;
/** A: atrasado en producción · B: dos fábricas · C: lista para despacho · D: despachada · E: completada y facturada. */
const p = {} as Record<'A' | 'B' | 'C' | 'D' | 'E' | 'sinNota' | 'notaAnulada' | 'anulada' | 'emitida', Cotizacion>;

beforeAll(async () => {
  t = await preparar();
  const despacho = (q: Cotizacion, d: Partial<NonNullable<Cotizacion['despacho']>>) =>
    t.cambiar(q, (c) => (c.despacho = { direccion: null, transporte: null, ...c.despacho, ...d }));
  p.A = await despacho(await t.pedido({ cliente: 'Constructora Lingue SpA', rut: '76.543.210-3' }), {
    direccion: 'Los Robles 1, Temuco',
    transporte: 'Starken',
    fechaProgramada: '2026-11-30',
  });
  p.B = await despacho(await t.pedido({ cliente: 'Bruno Díaz', fabricas: ['panguipulli', 'santiago'] }), {
    fechaProgramada: '2026-12-09',
  });
  p.C = await t.lista(await t.pedido({ cliente: 'Carla Ñúñez' }));
  p.C = await despacho(p.C, { transporte: 'starken ', fechaProgramada: '2026-12-05' });
  let d = await t.lista(await t.pedido({ cliente: 'Daniela Paz' }));
  d = await t.ejecutar(d, { tipo: 'operacion', paso: 'despachada', despacho: { transporte: 'Starken' }, guia: 'XK-5531' });
  p.D = d;
  let e = await t.lista(await t.pedido({ cliente: 'Elena Mora' }));
  e = await t.ejecutar(e, { tipo: 'operacion', paso: 'despachada', despacho: { transporte: 'Chevalier' } });
  e = await t.ejecutar(e, { tipo: 'operacion', paso: 'completada' });
  p.E = await t.cambiar(e, (c) => (c.facturacion = { ...c.facturacion!, estado: 'facturada', tipo: 'boleta', identificadorExterno: '991' }));
  p.sinNota = await t.aprobada({ cliente: 'Sin Nota' });
  p.notaAnulada = await t.cambiar(await t.pedido({ cliente: 'Nota Anulada' }), (c) => (c.notas[0].anulada = true));
  p.anulada = await t.cambiar(await t.pedido({ cliente: 'Cotización Anulada' }), (c) => (c.estado = 'anulada'));
  p.emitida = await t.emitida({ cliente: 'Solo Emitida' });
});
afterAll(limpiar);

const listar = (f: FiltrosDespachos = {}) => listarDespachos(t.almacen.baseDatos(), f, HOY);
const ids = (f: FiltrosDespachos = {}) => listar(f).filas.map((fila) => fila.id);
const de = (...claves: (keyof typeof p)[]) => claves.map((c) => p[c].id);

describe('qué pedidos entran', () => {
  it('solo aprobadas con nota vigente; sin completadas salvo que se pidan', () => {
    const r = listar();
    expect(r.filas.map((f) => f.id)).toEqual(de('A', 'C', 'B', 'D'));
    expect(r).toMatchObject({ total: 4, pagina: 1, porPagina: 50 });
    expect(r.conteos).toEqual({ produccion: 2, lista: 0, despachada: 1, completada: 1 });
    const todos = listar({ completados: true });
    expect(todos.filas.map((f) => f.id)).toEqual(de('A', 'C', 'B', 'D', 'E'));
    expect(todos.conteos).toEqual({ produccion: 2, lista: 0, despachada: 1, completada: 2 });
  });

  it('arma la fila con notas, despacho, facturación, montos, fechas y etapa', () => {
    const [a] = listar({ id: p.A.id }).filas;
    expect(a).toMatchObject({
      id: p.A.id,
      numero: p.A.numero,
      cliente: { nombre: 'Constructora Lingue SpA', rut: '76.543.210-3', telefono: null },
      notas: [{ numero: p.A.notas[0].numero, fabrica: 'panguipulli', etapa: 'pendiente', inicioProduccion: null }],
      despacho: {
        direccion: 'Los Robles 1, Temuco',
        transporte: 'Starken',
        entregaComprometida: null,
        destino: null,
        fechaProgramada: '2026-11-30',
        guia: null,
        seguimiento: null,
        fechaSalida: null,
      },
      facturacion: { estado: 'pendiente', receptor: null, tipo: null, identificadorExterno: null },
      montos: { total: p.A.montos.total, pagado: Math.ceil(p.A.montos.total / 2), saldo: p.A.montos.total - Math.ceil(p.A.montos.total / 2) },
      estadoOperativo: 'pedido_generado',
      aprobada: APROBACION,
      completada: null,
      etapa: { actual: 1, clave: 'produccion', indicadores: ['atrasado'], accion: { paso: 'iniciar_produccion' } },
    });
    expect(a.notas[0].pdf).toBe(p.A.notas[0].pdf);
    const [b] = listar({ id: p.B.id }).filas;
    expect(b.notas.map((n) => n.fabrica)).toEqual(['panguipulli', 'santiago']);
    const [e] = listar({ id: p.E.id }).filas;
    expect(e).toMatchObject({
      estadoOperativo: 'completada',
      completada: t.eventos(p.E).findLast((ev) => ev.tipo === 'completada')!.fecha,
      facturacion: { estado: 'facturada', tipo: 'boleta', identificadorExterno: '991' },
      etapa: { actual: 5, clave: 'completada', accion: null },
    });
    const [dd] = listar({ id: p.D.id }).filas;
    expect(dd.despacho).toMatchObject({ guia: 'XK-5531', fechaSalida: '2026-12-02T12:00:00.000Z' });
    expect(dd.etapa).toMatchObject({ clave: 'completada', indicadores: ['por_facturar'] });
  });

  it('con id entrega ese pedido aunque esté completado e ignora los demás filtros; si no es pedido, ninguno', () => {
    expect(ids({ id: p.E.id })).toEqual(de('E'));
    expect(ids({ id: p.A.id, fabrica: 'santiago', etapa: ['lista'] })).toEqual(de('A'));
    for (const fuera of ['sinNota', 'notaAnulada', 'anulada', 'emitida'] as const) expect(ids({ id: p[fuera].id })).toEqual([]);
  });

  it('sin una consulta por fila: conteos, filas y notas', () => {
    const db = t.almacen.baseDatos();
    const espia = vi.spyOn(db, 'prepare');
    listar({ completados: true });
    expect(espia).toHaveBeenCalledTimes(3);
    espia.mockClear();
    listar({ completados: true, etapa: ['produccion'] });
    expect(espia).toHaveBeenCalledTimes(4);
    espia.mockRestore();
  });
});

describe('filtros', () => {
  it('etapa, una o varias; los conteos no la consideran', () => {
    const r = listar({ etapa: ['produccion'] });
    expect(r.filas.map((f) => f.id)).toEqual(de('A', 'B'));
    expect(r.total).toBe(2);
    expect(r.conteos).toEqual({ produccion: 2, lista: 0, despachada: 1, completada: 1 });
    expect(ids({ etapa: ['produccion', 'despachada'] })).toEqual(de('A', 'C', 'B'));
    expect(ids({ etapa: ['completada'] })).toEqual(de('D'));
    expect(ids({ etapa: ['completada'], completados: true })).toEqual(de('D', 'E'));
    expect(ids({ etapa: ['lista'] })).toEqual([]);
  });

  it('búsqueda por N° de cotización, N° de nota, cliente, RUT, dirección y guía', () => {
    expect(ids({ q: `N° ${p.A.numero}` })).toContain(p.A.id);
    expect(ids({ q: `${p.A.numero}` })).toContain(p.A.id);
    const santiago = p.B.notas.find((n) => n.fabrica === 'santiago')!.numero;
    expect(ids({ q: String(santiago) })).toContain(p.B.id);
    expect(ids({ q: 'lingue' })).toEqual(de('A'));
    expect(ids({ q: 'nunez' })).toEqual(de('C'));
    expect(ids({ q: '76543210' })).toEqual(de('A'));
    expect(ids({ q: '76.543.210-3' })).toEqual(de('A'));
    expect(ids({ q: 'robles temuco' })).toEqual(de('A'));
    expect(ids({ q: 'XK-5531' })).toEqual(de('D'));
    expect(ids({ q: 'elena' })).toEqual([]);
    expect(ids({ q: 'elena', completados: true })).toEqual(de('E'));
    expect(ids({ q: '100%_' })).toEqual([]);
  });

  it('fábrica, transportista (sin distinguir mayúsculas) y rango de fecha programada', () => {
    expect(ids({ fabrica: 'santiago' })).toEqual(de('B'));
    expect(ids({ fabrica: 'panguipulli' })).toEqual(de('A', 'C', 'B', 'D'));
    expect(ids({ transportista: ' STARKEN ' })).toEqual(de('A', 'C', 'D'));
    expect(ids({ transportista: 'chevalier', completados: true })).toEqual(de('E'));
    expect(ids({ desde: '2026-12-05', hasta: '2026-12-09' })).toEqual(de('C', 'B'));
    expect(ids({ desde: '2026-12-06' })).toEqual(de('B'));
    expect(ids({ hasta: '2026-11-30' })).toEqual(de('A'));
  });

  it('atrasados, sin guía y por facturar', () => {
    expect(ids({ atrasados: true })).toEqual(de('A'));
    expect(listar({ atrasados: true, hasta: '2026-11-29' }).total).toBe(0);
    expect(ids({ sinGuia: true })).toEqual(de('C'));
    expect(ids({ sinGuia: true, completados: true })).toEqual(de('C', 'E'));
    expect(ids({ porFacturar: true, completados: true })).toEqual(de('D'));
  });
});

describe('orden y paginación', () => {
  it('prioridad: atrasados, fecha programada (vacías al final), aprobación y número', () => {
    expect(ids()).toEqual(de('A', 'C', 'B', 'D'));
    expect(ids({ orden: 'prioridad' })).toEqual(de('A', 'C', 'B', 'D'));
  });

  it('por pedido, cliente, salida y etapa, en los dos sentidos', () => {
    const porNumero = [...de('A', 'B', 'C', 'D')];
    expect(ids({ orden: 'pedido' })).toEqual(porNumero);
    expect(ids({ orden: '-pedido' })).toEqual([...porNumero].reverse());
    expect(ids({ orden: 'cliente' })).toEqual(de('B', 'C', 'A', 'D'));
    expect(ids({ orden: '-cliente' })).toEqual(de('D', 'A', 'C', 'B'));
    // La salida es la fecha en que salió o, si no, la programada; sin ninguna, al final.
    expect(ids({ orden: 'salida' })).toEqual(de('A', 'D', 'C', 'B'));
    expect(ids({ orden: '-salida' })).toEqual(de('B', 'C', 'D', 'A'));
    expect(ids({ orden: 'etapa' })).toEqual(de('A', 'B', 'C', 'D'));
    expect(ids({ orden: '-etapa' })).toEqual(de('D', 'C', 'A', 'B'));
  });

  it('pagina con el total de todas las páginas', () => {
    const r = listar({ porPagina: 2, pagina: 2 });
    expect(r.filas.map((f) => f.id)).toEqual(de('B', 'D'));
    expect(r).toMatchObject({ total: 4, pagina: 2, porPagina: 2 });
    expect(listar({ porPagina: 2, pagina: 3 }).filas).toEqual([]);
    expect(listar({ porPagina: 500 }).porPagina).toBe(200);
  });
});

describe('plan de la consulta', () => {
  it('parte del índice por estado y no recorre tablas hijas completas', () => {
    const db = t.almacen.baseDatos();
    registrarFuncionesDespachos(db);
    const c = consultasDespachos({ completados: true, q: 'lingue', fabrica: 'panguipulli', orden: 'prioridad' }, HOY);
    const plan = (sql: string, params: Record<string, unknown>) =>
      (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(params) as { detail: string }[]).map((f) => f.detail);
    const filas = plan(c.filas, c.params);
    const notas = plan(c.notas, { ids: '[]' });
    const conteos = plan(c.conteos, c.params);
    if (process.env.MOSTRAR_PLAN) console.info([...filas, '—', ...notas, '—', ...conteos].join('\n'));
    for (const detalle of [...filas, ...notas, ...conteos])
      expect(detalle).not.toMatch(/^SCAN (c|n|e|pg|m|cotizaciones|notas_pedido|eventos|pagos|cotizacion_montos)\b/);
    expect(filas[0]).toBe('SEARCH c USING INDEX idx_cotizacion_estado (estado=?)');
    expect(conteos[0]).toBe('SEARCH c USING INDEX idx_cotizacion_estado (estado=?)');
  });
});
