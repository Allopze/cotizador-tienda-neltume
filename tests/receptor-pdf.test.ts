import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clienteVacio } from '../src/catalogo/tipos';
import type { Cotizacion, Despacho, Fabrica } from '../src/negocio/estado';
import { montosVacios } from '../src/negocio/precios';
import { abrirBaseDatos, cerrarBaseDatos } from '../src/servidor/base-datos';
import { plantilla } from '../src/servidor/pdf';
import { RECEPTOR_GUARDADO } from './receptor-prueba';

// El bloque «Datos de quien recibe» en el HTML real del documento: solo en la nota de Panguipulli, justo después de la
// dirección de despacho, con el RUT y el celular formateados, y «No informado» en una nota generada antes de pedirlo.

const FECHA = '2026-11-20T12:00:00.000Z';
const cotizacion = (): Cotizacion => ({
  id: 'x',
  numero: 325,
  estado: 'aprobada',
  cliente: { ...clienteVacio(), nombre: 'Constructora Sur', rut: '76.543.210-3', comuna: 'Panguipulli' },
  solicitudes: [],
  montos: montosVacios(),
  incompletos: [],
  historial: [],
  creada: FECHA,
  actualizada: FECHA,
  pdf: null,
  fechaEmision: FECHA,
  origen: null,
  vence: '2026-12-04',
  descuento: 0,
  flete: 0,
  creadaPor: 'Paula',
  emitidaPor: 'Paula',
  aprobadaPor: 'Paula',
  anuladaPor: null,
  fechaAnulacion: null,
  motivoAnulacion: null,
  reemplazadaPor: null,
  versionCatalogo: null,
  notas: [],
});
const DESPACHO: Despacho = { direccion: 'Camino a Coñaripe km 4', transporte: 'Starken', entregaComprometida: null };

let dir = '';
let db: Database.Database;
const nota = (fabrica: Fabrica, despacho: Despacho | null, produccion = false) =>
  plantilla(cotizacion(), { tipo: 'nota', numero: 577, montos: montosVacios(), fecha: FECHA, fabrica, despacho, produccion }, db);
/** Texto visible del HTML, sin etiquetas, para leer el orden de los datos. */
const texto = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'neltume-receptor-pdf-'));
  vi.stubEnv('NELTUME_DB_PATH', join(dir, 'cotizador.sqlite'));
  db = abrirBaseDatos(join(dir, 'cotizador.sqlite'));
});
afterAll(async () => {
  cerrarBaseDatos(join(dir, 'cotizador.sqlite'));
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe('documento de la nota: Datos de quien recibe', () => {
  it('la nota de Panguipulli lo imprime justo después de la dirección de despacho, con RUT y celular formateados', async () => {
    const t = texto(await nota('panguipulli', { ...DESPACHO, ...RECEPTOR_GUARDADO }));
    expect(t).toContain(
      'Dirección de despacho Camino a Coñaripe km 4 Datos de quien recibe Nombre Ana Soto RUT 11.111.111-1 Teléfono +56 9 1234 5678 Transporte Starken',
    );
    expect(t).toContain('Entrega Por comprometer');
  });

  it('una nota de Panguipulli generada antes de pedirlo dice «No informado» y se imprime igual', async () => {
    const t = texto(await nota('panguipulli', DESPACHO));
    expect(t).toContain('Datos de quien recibe Nombre No informado RUT No informado Teléfono No informado Transporte');
  });

  it('la nota de Santiago, la orden de trabajo y la cotización no lo llevan', async () => {
    expect(await nota('santiago', { ...DESPACHO, ...RECEPTOR_GUARDADO })).not.toContain('Datos de quien recibe');
    const orden = await nota('panguipulli', { ...DESPACHO, ...RECEPTOR_GUARDADO }, true);
    expect(orden).not.toContain('Datos de quien recibe');
    expect(orden).not.toContain('11.111.111-1');
    const cot = await plantilla(
      { ...cotizacion(), despacho: { ...DESPACHO, ...RECEPTOR_GUARDADO } },
      { tipo: 'cotizacion', numero: 325, montos: montosVacios(), fecha: FECHA },
      db,
    );
    expect(cot).not.toContain('Datos de quien recibe');
  });
});
