import { afterEach, describe, expect, it, vi } from 'vitest';
import { csvDespachos, respuestaCsvDespachos } from '../src/servidor/exportar-despachos';
import { listarDespachos } from '../src/servidor/repositorio-despachos';
import { HOY, limpiar, preparar } from './despachos-preparar';

// Despachos en CSV: mismas filas y orden que la pantalla, celdas seguras para una planilla y descarga por partes
// cuando los pedidos pasan del máximo por archivo (aquí 2, para no armar miles de pedidos).

vi.mock('../src/servidor/pdf', () => ({
  prepararPdf: vi.fn(async () => {}),
  generarPdf: vi.fn(async () => {}),
  plantilla: vi.fn(async () => '<html/>'),
}));
vi.mock('../src/servidor/exportar', async (original) => ({
  ...(await original<typeof import('../src/servidor/exportar')>()),
  MAX_EXPORTACION: 2,
}));

afterEach(async () => {
  vi.clearAllMocks();
  await limpiar();
});

const lineas = async (r: Response) => (await r.text()).replace(/^﻿/, '').split('\r\n');

describe('CSV de Despachos', () => {
  it('encabezados, notas, fechas en dd-mm-aaaa y celdas sin fórmulas', async () => {
    const t = await preparar();
    let q = await t.pedido({ cliente: '=Constructora; Lingue', fabricas: ['panguipulli', 'santiago'] });
    q = await t.ejecutar(q, { tipo: 'logistica_despacho', fechaProgramada: '2026-12-09', guia: '-55' });
    const [fila] = listarDespachos(t.almacen.baseDatos(), {}, HOY).filas;
    const [encabezado, datos] = csvDespachos([fila]).split('\r\n');
    expect(encabezado.split(';').slice(0, 5)).toEqual(['Pedido', 'Cliente', 'RUT', 'Teléfono', 'Notas de pedido']);
    const celdas = datos.split(';');
    expect(celdas[0]).toBe(String(q.numero));
    expect(datos).toContain(`"'=Constructora; Lingue"`);
    expect(datos).toContain(`NP ${q.notas[0].numero} · Panguipulli / NP ${q.notas[1].numero} · Santiago`);
    expect(datos).toContain(';09-12-2026;');
    expect(datos).toContain(";'-55;");
    expect(datos).toContain(';Producción;');
  });

  it('un solo archivo si caben; si no, 409 con las partes y cada parte en el orden de la pantalla', async () => {
    const t = await preparar();
    const db = t.almacen.baseDatos();
    await t.pedido({ cliente: 'Uno' });
    const uno = await respuestaCsvDespachos(db, {}, undefined, HOY);
    expect(uno.status).toBe(200);
    expect(uno.headers.get('Content-Disposition')).toBe(`attachment; filename="despachos-${HOY}.csv"`);
    expect(uno.headers.get('Cache-Control')).toBe('no-store');
    expect(await lineas(uno)).toHaveLength(2);
    await t.pedido({ cliente: 'Dos' });
    await t.pedido({ cliente: 'Tres' });
    const todas = respuestaCsvDespachos(db, {}, undefined, HOY);
    expect(todas.status).toBe(409);
    expect(await todas.json()).toMatchObject({ codigo: 'exportacion_por_partes', detalle: { total: 3, partes: 2, porParte: 2 } });
    const orden = listarDespachos(db, {}, HOY).filas.map((f) => String(f.numero));
    const segunda = respuestaCsvDespachos(db, {}, 2, HOY);
    expect(segunda.headers.get('Content-Disposition')).toBe(`attachment; filename="despachos-${HOY}-parte-2-de-2.csv"`);
    expect((await lineas(segunda)).slice(1).map((l) => l.split(';')[0])).toEqual(orden.slice(2));
    const primera = respuestaCsvDespachos(db, {}, 1, HOY);
    expect((await lineas(primera)).slice(1).map((l) => l.split(';')[0])).toEqual(orden.slice(0, 2));
    expect(respuestaCsvDespachos(db, {}, 3, HOY).status).toBe(400);
    // Con filtros que dejan uno, un solo archivo.
    expect(respuestaCsvDespachos(db, { q: 'tres' }, undefined, HOY).status).toBe(200);
  });
});
