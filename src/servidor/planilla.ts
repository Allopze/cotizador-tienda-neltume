import { strToU8, zipSync } from 'fflate';

// Listados descargables (Historial y Despachos): un archivo de Excel (.xlsx) con las filas y las columnas de la
// pantalla. El CSV sigue disponible (`formato=csv`) solo para las apps ya instaladas, que lo piden con ese nombre.

export type FormatoPlanilla = 'csv' | 'xlsx';
export const FORMATOS_PLANILLA = ['csv', 'xlsx'] as const;

/**
 * Cómo se guarda y se muestra cada columna en Excel:
 * - `texto`: tal cual. - `numero`: un número sin separador de miles (un N° de cotización).
 * - `pesos`: un monto, con separador de miles, para poder sumarlo. - `decimal`: un número con decimales (un porcentaje).
 * - `fecha`: un día `AAAA-MM-DD`, que Excel muestra como fecha y deja ordenar y filtrar como tal.
 */
export type TipoColumna = 'texto' | 'numero' | 'pesos' | 'decimal' | 'fecha';

export interface Columna<T> {
  titulo: string;
  /** El valor de la celda; una `fecha` se entrega como `AAAA-MM-DD`. */
  valor: (fila: T) => string | number | null;
  tipo?: TipoColumna;
}

export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Excel no admite más de 32.767 caracteres en una celda. */
const MAX_CELDA = 32_767;

// --- CSV (solo para apps ya instaladas) ---------------------------------------------------------------------------

/**
 * Celda CSV: comillas cuando hace falta y un apóstrofo delante de textos que una planilla interpretaría como fórmula
 * (=, +, -, @), para que abrir el archivo nunca ejecute nada.
 */
function celdaCsv(valor: string | number | null, tipo: TipoColumna | undefined, fechaCsv: (dia: string) => string) {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'number') return tipo === 'decimal' ? String(valor).replace('.', ',') : String(valor);
  const texto = tipo === 'fecha' ? fechaCsv(valor) : valor;
  const seguro = /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
  return /[";\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/** Separador «;» (Excel en español) y líneas «\r\n». Sin la marca de UTF-8: la agrega quien arma la respuesta. */
export function csvDe<T>(columnas: Columna<T>[], filas: T[], fechaCsv: (dia: string) => string = (d) => d) {
  return [
    columnas.map((c) => celdaCsv(c.titulo, 'texto', fechaCsv)).join(';'),
    ...filas.map((f) => columnas.map((c) => celdaCsv(c.valor(f), c.tipo, fechaCsv)).join(';')),
  ].join('\r\n');
}

// --- Excel (.xlsx) ------------------------------------------------------------------------------------------------

/** Letras de la columna `n` (1 → A, 27 → AA). */
const letras = (n: number) => {
  let s = '';
  for (let i = n; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
};

/** Texto seguro para XML: sin los caracteres de control que un XML no admite y con los símbolos escapados. */
const xml = (texto: string) =>
  texto
    .toWellFormed()
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/** Días desde el 30-12-1899 (el día 0 de Excel) hasta `AAAA-MM-DD`; null si no es un día válido. */
export function diaExcel(dia: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dia);
  if (!m) return null;
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const instante = Date.UTC(a, mes - 1, d);
  const fecha = new Date(instante);
  // Un 31 de abril o un 30 de febrero no existen: no se guardan como otra fecha.
  if (fecha.getUTCFullYear() !== a || fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== d) return null;
  return Math.round(instante / 86_400_000) + 25_569;
}

// Estilos (`s` de cada celda): 0 normal, 1 encabezado, 2 monto con miles, 3 fecha dd-mm-aaaa.
const ESTILO = { texto: 0, encabezado: 1, pesos: 2, fecha: 3 } as const;
const ESTILOS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\-mm\\-yyyy"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EBE4"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const ancho = (c: Columna<never>, textos: number) => {
  if (c.tipo === 'fecha') return 12;
  if (c.tipo === 'pesos') return Math.max(12, Math.min(16, c.titulo.length + 2));
  return Math.max(8, Math.min(48, Math.max(c.titulo.length + 2, textos + 2)));
};

/**
 * El libro de Excel con una hoja: la fila de títulos (fija arriba y con filtros) y una fila por cada elemento de
 * `filas`. Los textos van como texto (nunca se interpretan como fórmula), los montos como números y las fechas como
 * fechas. Sin más dependencias que el zip de `fflate`.
 */
export function xlsxDe<T>(hoja: string, columnas: Columna<T>[], filas: T[]): Uint8Array {
  // Excel rechaza \ / ? * [ ] : en el nombre de una hoja, un apóstrofo al inicio o al final y más de 31 letras.
  const nombreHoja = hoja.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31).replace(/^'+|'+$/g, '').trim() || 'Hoja1';
  const largos = columnas.map((c) => c.titulo.length);
  const celdas = (valor: string | number | null, tipo: TipoColumna | undefined, col: number, fila: number) => {
    const ref = `${letras(col + 1)}${fila}`;
    if (valor === null || valor === undefined || valor === '') return '';
    if (typeof valor === 'number') return Number.isFinite(valor) ? `<c r="${ref}"${tipo === 'pesos' ? ` s="${ESTILO.pesos}"` : ''}><v>${valor}</v></c>` : '';
    if (tipo === 'fecha') {
      const dia = diaExcel(valor);
      if (dia !== null) return `<c r="${ref}" s="${ESTILO.fecha}"><v>${dia}</v></c>`;
    }
    const texto = valor.length > MAX_CELDA ? valor.slice(0, MAX_CELDA) : valor;
    largos[col] = Math.max(largos[col], Math.min(texto.length, 60));
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(texto)}</t></is></c>`;
  };
  const encabezado = columnas
    .map((c, i) => `<c r="${letras(i + 1)}1" s="${ESTILO.encabezado}" t="inlineStr"><is><t>${xml(c.titulo)}</t></is></c>`)
    .join('');
  const cuerpo = filas
    .map((f, n) => `<row r="${n + 2}">${columnas.map((c, i) => celdas(c.valor(f), c.tipo, i, n + 2)).join('')}</row>`)
    .join('');
  const ultima = `${letras(columnas.length)}${filas.length + 1}`;
  const hojaXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<dimension ref="A1:${ultima}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${columnas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${ancho(c as Columna<never>, largos[i])}" customWidth="1"/>`).join('')}</cols>
<sheetData><row r="1" ht="30" customHeight="1">${encabezado}</row>${cuerpo}</sheetData>
<autoFilter ref="A1:${ultima}"/>
</worksheet>`;
  const archivos: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(nombreHoja)}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(ESTILOS_XML),
    'xl/worksheets/sheet1.xml': strToU8(hojaXml),
  };
  // Fecha fija: el mismo listado da el mismo archivo.
  return zipSync(archivos, { level: 6, mtime: new Date('2000-01-01T00:00:00Z') });
}

// --- Respuesta ----------------------------------------------------------------------------------------------------

/** El archivo en el formato pedido: su contenido, su tipo y su extensión. */
export function archivoPlanilla<T>(
  formato: FormatoPlanilla,
  hoja: string,
  columnas: Columna<T>[],
  filas: T[],
  fechaCsv?: (dia: string) => string,
): { cuerpo: Blob; tipo: string; extension: FormatoPlanilla } {
  if (formato === 'xlsx')
    return { cuerpo: new Blob([xlsxDe(hoja, columnas, filas) as BlobPart]), tipo: TIPO_XLSX, extension: 'xlsx' };
  return {
    // La marca de UTF-8 al inicio: Excel lee bien los acentos y la eñe.
    cuerpo: new Blob([`﻿${csvDe(columnas, filas, fechaCsv)}`]),
    tipo: 'text/csv; charset=utf-8',
    extension: 'csv',
  };
}
