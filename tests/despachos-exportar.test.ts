import { afterEach, describe, expect, it, vi } from 'vitest';
import { csvDespachos, respuestaDespachos } from '../src/servidor/exportar-despachos';
import { TIPO_XLSX } from '../src/servidor/planilla';
import { listarDespachos } from '../src/servidor/repositorio-despachos';
import { HOY, limpiar, preparar } from './despachos-preparar';
import { fila, leerXlsx, titulos } from './xlsx-lector';

// Despachos en Excel: mismas filas y orden que la pantalla, montos y fechas como tales, celdas seguras y descarga por
// partes cuando los pedidos pasan del máximo por archivo (aquí 2, para no armar miles de pedidos). El CSV sigue solo
// para las apps ya instaladas.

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
const libro = async (r: Response) => leerXlsx(new Uint8Array(await r.arrayBuffer()));
/** El N° de pedido de cada fila de datos, en el orden del archivo. */
const pedidos = (l: ReturnType<typeof leerXlsx>) => l.filas.slice(1).map((f) => String(f[0].valor));

describe('Excel de Despachos', () => {
  it('títulos, notas, fechas como fechas, montos como números y textos que nunca son fórmulas', async () => {
    const t = await preparar();
    let q = await t.pedido({ cliente: '=Constructora; Lingue', fabricas: ['panguipulli', 'santiago'] });
    q = await t.ejecutar(q, { tipo: 'logistica_despacho', fechaProgramada: '2026-12-09', guia: '-55' });
    const r = respuestaDespachos(t.almacen.baseDatos(), {}, 'xlsx', undefined, HOY);
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toBe(TIPO_XLSX);
    expect(r.headers.get('Content-Disposition')).toBe(`attachment; filename="despachos-${HOY}.xlsx"`);
    const l = await libro(r);
    expect(l.hoja).toBe('Despachos');
    expect(titulos(l).slice(0, 5)).toEqual(['Pedido', 'Cliente', 'RUT', 'Teléfono', 'Notas de pedido']);
    const f = fila(l, 1);
    expect(f['Pedido']).toMatchObject({ valor: q.numero, tipo: null });
    // Sin apóstrofo: una celda de texto de Excel no se interpreta como fórmula.
    expect(f['Cliente']).toMatchObject({ valor: '=Constructora; Lingue', tipo: 'inlineStr' });
    expect(f['Guía']).toMatchObject({ valor: '-55', tipo: 'inlineStr' });
    expect(f['Notas de pedido'].valor).toBe(`NP ${q.notas[0].numero} · Panguipulli / NP ${q.notas[1].numero} · Santiago`);
    expect(f['Fecha programada']).toMatchObject({ valor: 46_365, estilo: 3 }); // 09-12-2026
    expect(f['Etapa'].valor).toBe('Producción');
    expect(f['Total']).toMatchObject({ estilo: 2 });
    expect(typeof f['Total'].valor).toBe('number');
  });

  it('un solo archivo si caben; si no, 409 con las partes y cada parte en el orden de la pantalla', async () => {
    const t = await preparar();
    const db = t.almacen.baseDatos();
    await t.pedido({ cliente: 'Uno' });
    const uno = respuestaDespachos(db, {}, 'xlsx', undefined, HOY);
    expect(uno.status).toBe(200);
    expect(uno.headers.get('Cache-Control')).toBe('no-store');
    expect((await libro(uno)).filas).toHaveLength(2);
    await t.pedido({ cliente: 'Dos' });
    await t.pedido({ cliente: 'Tres' });
    const todas = respuestaDespachos(db, {}, 'xlsx', undefined, HOY);
    expect(todas.status).toBe(409);
    expect(await todas.json()).toMatchObject({ codigo: 'exportacion_por_partes', detalle: { total: 3, partes: 2, porParte: 2 } });
    const orden = listarDespachos(db, {}, HOY).filas.map((f) => String(f.numero));
    const segunda = respuestaDespachos(db, {}, 'xlsx', 2, HOY);
    expect(segunda.headers.get('Content-Disposition')).toBe(`attachment; filename="despachos-${HOY}-parte-2-de-2.xlsx"`);
    expect(pedidos(await libro(segunda))).toEqual(orden.slice(2));
    expect(pedidos(await libro(respuestaDespachos(db, {}, 'xlsx', 1, HOY)))).toEqual(orden.slice(0, 2));
    expect(respuestaDespachos(db, {}, 'xlsx', 3, HOY).status).toBe(400);
    // Con filtros que dejan uno, un solo archivo.
    expect(respuestaDespachos(db, { q: 'tres' }, 'xlsx', undefined, HOY).status).toBe(200);
  });
});

describe('CSV de Despachos (solo para las apps ya instaladas)', () => {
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

  it('sigue entregando el CSV de siempre, con la marca de UTF-8 y por partes', async () => {
    const t = await preparar();
    const db = t.almacen.baseDatos();
    await t.pedido({ cliente: 'Uno' });
    const uno = respuestaDespachos(db, {}, 'csv', undefined, HOY);
    expect(uno.status).toBe(200);
    expect(uno.headers.get('Content-Disposition')).toBe(`attachment; filename="despachos-${HOY}.csv"`);
    expect(uno.headers.get('Cache-Control')).toBe('no-store');
    expect(await lineas(uno)).toHaveLength(2);
    await t.pedido({ cliente: 'Dos' });
    await t.pedido({ cliente: 'Tres' });
    const todas = respuestaDespachos(db, {}, 'csv', undefined, HOY);
    expect(todas.status).toBe(409);
    const orden = listarDespachos(db, {}, HOY).filas.map((f) => String(f.numero));
    const segunda = respuestaDespachos(db, {}, 'csv', 2, HOY);
    expect(segunda.headers.get('Content-Disposition')).toBe(`attachment; filename="despachos-${HOY}-parte-2-de-2.csv"`);
    expect((await lineas(segunda)).slice(1).map((l) => l.split(';')[0])).toEqual(orden.slice(2));
    const primera = respuestaDespachos(db, {}, 'csv', 1, HOY);
    expect((await lineas(primera)).slice(1).map((l) => l.split(';')[0])).toEqual(orden.slice(0, 2));
  });
});
