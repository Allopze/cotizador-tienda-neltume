import { strFromU8, unzipSync } from 'fflate';
import { SaxesParser } from 'saxes';

// Lector mínimo de los Excel que genera `src/servidor/planilla.ts`, para las pruebas: abre el zip, lee la hoja con un
// parser de XML estricto (un XML mal formado lanza) y entrega cada celda con su valor y su estilo.

export interface CeldaLeida {
  /** «A1», «B7»… */
  ref: string;
  valor: string | number;
  /** `s` de la celda: 0 normal, 1 encabezado, 2 monto con miles, 3 fecha dd-mm-aaaa. */
  estilo: number;
  /** «inlineStr» para un texto; sin tipo, un número. */
  tipo: string | null;
}

export interface Libro {
  /** Nombres de las partes del zip. */
  partes: string[];
  hoja: string;
  filas: CeldaLeida[][];
  /** Panel fijo de la fila de títulos y filtro de la hoja, tal como los lee Excel. */
  congelada: boolean;
  filtro: string | null;
}

export function leerXlsx(bytes: Uint8Array): Libro {
  const zip = unzipSync(bytes);
  const partes = Object.keys(zip);
  for (const nombre of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/styles.xml'])
    if (!zip[nombre]) throw new Error(`Falta la parte ${nombre}`);
  // Todas las partes tienen que ser XML bien formado.
  for (const nombre of partes) {
    const p = new SaxesParser();
    p.on('error', (e) => {
      throw new Error(`${nombre}: ${e.message}`);
    });
    p.write(strFromU8(zip[nombre])).close();
  }
  const hoja = /<sheet name="([^"]*)"/.exec(strFromU8(zip['xl/workbook.xml']))?.[1] ?? '';
  const filas: CeldaLeida[][] = [];
  let celda: CeldaLeida | null = null;
  let texto = '';
  let congelada = false;
  let filtro: string | null = null;
  const p = new SaxesParser();
  p.on('error', (e) => {
    throw e;
  });
  p.on('opentag', (t) => {
    const a = t.attributes as Record<string, string>;
    if (t.name === 'row') filas.push([]);
    else if (t.name === 'c') celda = { ref: a.r, valor: '', estilo: Number(a.s ?? 0), tipo: a.t ?? null };
    else if (t.name === 'pane') congelada = a.state === 'frozen';
    else if (t.name === 'autoFilter') filtro = a.ref;
    texto = '';
  });
  p.on('text', (t) => {
    texto += t;
  });
  p.on('closetag', (t) => {
    if (!celda) return;
    if (t.name === 'v') celda.valor = Number(texto);
    else if (t.name === 't') celda.valor = texto;
    else if (t.name === 'c') {
      filas.at(-1)!.push(celda);
      celda = null;
    }
  });
  p.write(strFromU8(zip['xl/worksheets/sheet1.xml'])).close();
  return { partes, hoja, filas, congelada, filtro };
}

/** Los valores de una fila por el título de su columna: `fila(libro, 1)['Pedido']`. */
export function fila(libro: Libro, n: number): Record<string, CeldaLeida> {
  const titulos = new Map(libro.filas[0].map((c) => [c.ref.replace(/\d+$/, ''), String(c.valor)]));
  return Object.fromEntries(libro.filas[n].map((c) => [titulos.get(c.ref.replace(/\d+$/, ''))!, c]));
}

/** Los títulos de la primera fila. */
export const titulos = (libro: Libro) => libro.filas[0].map((c) => String(c.valor));
