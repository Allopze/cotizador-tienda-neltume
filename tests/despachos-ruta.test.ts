import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cerrarAlmacen } from '../src/servidor/almacen';
import { preparar } from './despachos-preparar';
import { leerXlsx } from './xlsx-lector';
import { montarInstalacion } from './sesion-prueba';

// GET /api/despachos: sesión con rol de administración, filtros validados, 404 con un id que no es pedido y nunca
// en caché (PLAN_DESPACHOS.md §2.4).

vi.mock('../src/servidor/pdf', () => ({
  prepararPdf: vi.fn(async () => {}),
  generarPdf: vi.fn(async () => {}),
  plantilla: vi.fn(async () => '<html/>'),
}));

let desmontar: (() => Promise<void>) | undefined;
afterEach(async () => {
  vi.useRealTimers();
  await desmontar?.();
  desmontar = undefined;
});

async function montar() {
  const instalacion = await montarInstalacion('despachos');
  const admin = await instalacion.cuenta('ana@neltume.test', 'admin', 'Ana');
  const vendedora = await instalacion.cuenta('bea@neltume.test', 'user', 'Bea');
  // Los pedidos se arman en la misma base que lee la ruta (NELTUME_DB_PATH de la instalación).
  const t = await preparar({ dir: instalacion.directorio });
  desmontar = async () => {
    cerrarAlmacen(join(instalacion.directorio, 'cotizador.sqlite'));
    await instalacion.desmontar();
  };
  const { GET } = await import('../src/app/api/despachos/route');
  /** Con la sesión de administración, salvo otra cookie o `null` (sin sesión). */
  const pedir = (consulta = '', cookie: string | null = admin.cookie) =>
    GET(instalacion.peticion(`/api/despachos${consulta}`, { cookie: cookie ?? undefined }));
  return { ...instalacion, t, admin, vendedora, pedir };
}

describe('GET /api/despachos', () => {
  it('401 sin sesión y 403 sin rol de administración, sin caché', async () => {
    const { pedir, vendedora } = await montar();
    const sin = await pedir('', null);
    expect(sin.status).toBe(401);
    expect(sin.headers.get('Cache-Control')).toBe('no-store');
    const usuario = await pedir('', vendedora.cookie);
    expect(usuario.status).toBe(403);
    expect(usuario.headers.get('Cache-Control')).toBe('no-store');
  });

  it('responde la página de pedidos con sus conteos', async () => {
    const { pedir, t } = await montar();
    const q = await t.pedido({ cliente: 'Constructora Lingue SpA' });
    await t.aprobada({ cliente: 'Sin nota' });
    const r = await pedir('?pagina=1&porPagina=50');
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    const cuerpo = await r.json();
    expect(cuerpo).toMatchObject({
      total: 1,
      pagina: 1,
      porPagina: 50,
      conteos: { produccion: 1, lista: 0, despachada: 0, completada: 0 },
    });
    expect(cuerpo.filas).toHaveLength(1);
    expect(cuerpo.filas[0]).toMatchObject({
      id: q.id,
      numero: q.numero,
      cliente: { nombre: 'Constructora Lingue SpA' },
      estadoOperativo: 'pedido_generado',
      etapa: { clave: 'produccion', etiqueta: 'Producción', accion: { paso: 'iniciar_produccion', fabrica: 'panguipulli' } },
    });
    const filtrado = await (await pedir('?etapa=lista,despachada&atrasados=true&sinGuia=false&orden=-salida&fabrica=santiago')).json();
    expect(filtrado).toMatchObject({ total: 0, filas: [], conteos: { produccion: 0 } });
    const excel = await pedir('?formato=xlsx&etapa=produccion');
    expect(excel.status).toBe(200);
    expect(excel.headers.get('Content-Type')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(excel.headers.get('Cache-Control')).toBe('no-store');
    expect(leerXlsx(new Uint8Array(await excel.arrayBuffer())).filas).toHaveLength(2);
    // El CSV de siempre, para las apps ya instaladas.
    const csv = await pedir('?formato=csv&etapa=produccion');
    expect(csv.status).toBe(200);
    expect(csv.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
    expect((await csv.text()).split('\r\n')).toHaveLength(2);
  });

  it('con id entrega ese pedido o 404 si no es un pedido', async () => {
    const { pedir, t } = await montar();
    const q = await t.pedido();
    const sinNota = await t.aprobada();
    const una = await pedir(`?id=${q.id}`);
    expect(una.status).toBe(200);
    expect((await una.json()).filas.map((f: { id: string }) => f.id)).toEqual([q.id]);
    for (const id of [sinNota.id, '0b6a6f6e-4b8f-4c1d-9a63-2f1f7c2f9a10']) {
      const r = await pedir(`?id=${id}`);
      expect(r.status).toBe(404);
      expect(r.headers.get('Cache-Control')).toBe('no-store');
      expect(await r.json()).toMatchObject({ error: 'No se encontró el pedido.' });
    }
  });

  it('400 con filtros inválidos', async () => {
    const { pedir } = await montar();
    for (const consulta of [
      '?etapa=nota',
      '?etapa=produccion,otra',
      '?fabrica=temuco',
      '?desde=09-12-2026',
      '?hasta=2026-13-01',
      '?atrasados=si',
      '?orden=fecha',
      '?pagina=0',
      '?porPagina=201',
      '?id=412',
      '?formato=pdf',
      '?formato=xlsx&parte=0',
      '?formato=csv&parte=0',
      `?q=${'x'.repeat(201)}`,
    ]) {
      const r = await pedir(consulta);
      expect(r.status, consulta).toBe(400);
      expect(r.headers.get('Cache-Control')).toBe('no-store');
      expect(await r.json()).toEqual({ error: 'Filtros inválidos.', codigo: 'solicitud_invalida' });
    }
  });
});
