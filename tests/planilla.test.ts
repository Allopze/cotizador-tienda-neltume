import { describe, expect, it } from 'vitest';
import { archivoPlanilla, csvDe, diaExcel, TIPO_XLSX, xlsxDe, type Columna } from '../src/servidor/planilla';
import { fila, leerXlsx, titulos } from './xlsx-lector';

type F = { n: number | null; cliente: string | null; total: number | null; dia: string | null; pct: number | null };
const columnas: Columna<F>[] = [
  { titulo: 'N°', valor: (f) => f.n, tipo: 'numero' },
  { titulo: 'Cliente', valor: (f) => f.cliente },
  { titulo: 'Total', valor: (f) => f.total, tipo: 'pesos' },
  { titulo: 'Fecha', valor: (f) => f.dia, tipo: 'fecha' },
  { titulo: 'Descuento %', valor: (f) => f.pct, tipo: 'decimal' },
];
const filas: F[] = [
  { n: 340, cliente: 'Constructora Peñaflor & Hijos "Ltda."', total: 1027664, dia: '2026-12-03', pct: 10.5 },
  { n: 341, cliente: null, total: null, dia: null, pct: 0 },
];

describe('Excel (.xlsx) de los listados', () => {
  it('un libro válido: hoja, títulos, panel fijo y filtro', () => {
    const libro = leerXlsx(xlsxDe('Despachos', columnas, filas));
    expect(libro.hoja).toBe('Despachos');
    expect(titulos(libro)).toEqual(['N°', 'Cliente', 'Total', 'Fecha', 'Descuento %']);
    expect(libro.filas).toHaveLength(3);
    expect(libro.congelada).toBe(true);
    expect(libro.filtro).toBe('A1:E3');
    expect(libro.filas[0].every((c) => c.estilo === 1)).toBe(true);
  });

  it('cada columna guarda su tipo: números, montos con miles, fechas como fechas y textos como texto', () => {
    const f = fila(leerXlsx(xlsxDe('Hoja', columnas, filas)), 1);
    expect(f['N°']).toMatchObject({ valor: 340, tipo: null, estilo: 0 });
    expect(f['Cliente']).toMatchObject({ valor: 'Constructora Peñaflor & Hijos "Ltda."', tipo: 'inlineStr' });
    expect(f['Total']).toMatchObject({ valor: 1027664, estilo: 2 });
    // 3 de diciembre de 2026: el día 46000 + 28 desde 1899-12-30, como lo cuenta Excel.
    expect(f['Fecha']).toMatchObject({ valor: diaExcel('2026-12-03'), estilo: 3 });
    expect(f['Fecha'].valor).toBe(46_359);
    expect(f['Descuento %']).toMatchObject({ valor: 10.5, estilo: 0 });
  });

  it('las celdas vacías no se escriben y un cero es un cero', () => {
    const f = fila(leerXlsx(xlsxDe('Hoja', columnas, filas)), 2);
    expect(Object.keys(f).sort()).toEqual(['Descuento %', 'N°']);
    expect(f['Descuento %'].valor).toBe(0);
  });

  it('un texto que empieza con = + - @ queda como texto: abrirlo nunca ejecuta nada', () => {
    const textos = ['=1+1', '+56912345678', '-55', '@SUMA(A1)', "=HYPERLINK(\"http://x\")"];
    const libro = leerXlsx(xlsxDe('Hoja', [{ titulo: 'Dato', valor: (t: string) => t }], textos));
    expect(libro.filas.slice(1).map((r) => [r[0].valor, r[0].tipo])).toEqual(textos.map((t) => [t, 'inlineStr']));
    expect(libro.partes.join()).not.toContain('<f>');
  });

  it('escapa los símbolos de XML y quita los caracteres de control que un XML no admite', () => {
    const libro = leerXlsx(
      xlsxDe('Hoja', [{ titulo: 'Dato', valor: (t: string) => t }], ['Ana <Soto> & "Co."', 'línea 1\nlínea 2', 'con\u0007control\u0000nulo', 'suelta\ud800mal']),
    );
    expect(libro.filas.slice(1).map((r) => r[0].valor)).toEqual(['Ana <Soto> & "Co."', 'línea 1\nlínea 2', 'concontrolnulo', 'suelta�mal']);
  });

  it('una fecha que no existe se deja como texto y un texto largo se corta al máximo de Excel', () => {
    const libro = leerXlsx(
      xlsxDe('Hoja', [{ titulo: 'Fecha', valor: (t: string) => t, tipo: 'fecha' }], ['2026-02-30', '2026-04-31', 'no es fecha', 'x'.repeat(40_000)]),
    );
    const celdas = libro.filas.slice(1).map((r) => r[0]);
    expect(celdas.slice(0, 3).map((c) => [c.valor, c.tipo])).toEqual([['2026-02-30', 'inlineStr'], ['2026-04-31', 'inlineStr'], ['no es fecha', 'inlineStr']]);
    expect(String(celdas[3].valor)).toHaveLength(32_767);
    expect(diaExcel('2024-02-29')).not.toBeNull();
    expect(diaExcel('2026-02-29')).toBeNull();
  });

  it('muchas columnas: las letras pasan de la Z, y el nombre de la hoja no lleva signos que Excel rechaza', () => {
    const cols: Columna<number>[] = Array.from({ length: 30 }, (_, i) => ({ titulo: `C${i + 1}`, valor: (n) => n + i }));
    const libro = leerXlsx(xlsxDe('Cotizaciones: [2026]/12?', cols, [1]));
    expect(libro.hoja).toBe('Cotizaciones 2026 12');
    expect(libro.filas[0].at(26)?.ref).toBe('AA1');
    expect(libro.filas[1].at(-1)?.ref).toBe('AD2');
    expect(libro.filtro).toBe('A1:AD2');
  });

  it('sin filas, el libro igual abre con sus títulos; el mismo listado da el mismo archivo', () => {
    const vacio = xlsxDe('Hoja', columnas, []);
    expect(leerXlsx(vacio).filas).toHaveLength(1);
    expect(Buffer.from(xlsxDe('Hoja', columnas, filas)).equals(Buffer.from(xlsxDe('Hoja', columnas, filas)))).toBe(true);
  });
});

describe('formato de la descarga', () => {
  it('xlsx entrega el libro; csv, el de siempre (con la marca de UTF-8 y las fechas que se le indiquen)', async () => {
    const excel = archivoPlanilla('xlsx', 'Hoja', columnas, filas);
    expect(excel).toMatchObject({ tipo: TIPO_XLSX, extension: 'xlsx' });
    expect(leerXlsx(new Uint8Array(await excel.cuerpo.arrayBuffer())).filas).toHaveLength(3);

    const csv = archivoPlanilla('csv', 'Hoja', columnas, filas, (d) => d.split('-').reverse().join('-'));
    expect(csv).toMatchObject({ tipo: 'text/csv; charset=utf-8', extension: 'csv' });
    const texto = await csv.cuerpo.text();
    expect(Buffer.from(await csv.cuerpo.arrayBuffer()).subarray(0, 3).toString('hex')).toBe('efbbbf');
    expect(texto.replace(/^﻿/, '').split('\r\n')).toEqual([
      'N°;Cliente;Total;Fecha;Descuento %',
      '340;"Constructora Peñaflor & Hijos ""Ltda.""";1027664;03-12-2026;10,5',
      '341;;;;0',
    ]);
  });

  it('el CSV neutraliza fórmulas con un apóstrofo (el Excel no lo necesita)', () => {
    expect(csvDe([{ titulo: 'D', valor: (t: string) => t }], ['=1+1', '-55']).split('\r\n').slice(1)).toEqual(["'=1+1", "'-55"]);
  });
});
