import Database from 'better-sqlite3';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Almacen } from '../src/servidor/almacen';
import {
  abrirBaseDatos,
  cerrarBaseDatos,
  faltantesEsquema,
  VERSION_ESQUEMA,
} from '../src/servidor/base-datos';
import { clienteVacio } from '../src/catalogo/tipos';
import type { Cotizacion } from '../src/negocio/estado';
import { montosVacios, REGLAS } from '../src/negocio/precios';

// v35: una base puede quedar con `user_version` adelantado y columnas sin agregar si la migró una versión intermedia
// del código (pasó con la v29: `despacho_huella` y `emisiones_en_curso.numero`). Como `crearEsquema` confía en el
// número, esas bases ya no pasaban por el bloque y fallaban al guardar con «no column named …». Ahora, al abrir, se
// compara el esquema contra el que producen las migraciones y se completa lo que falte.

let dir: string | undefined;
afterEach(async () => {
  cerrarBaseDatos();
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

const FECHA = '2026-12-01T12:00:00.000Z';
function cotizacion(id: string, numero: number): Cotizacion {
  return {
    id,
    numero,
    estado: 'borrador',
    cliente: { ...clienteVacio(), nombre: `Cliente ${numero}` },
    solicitudes: [],
    montos: montosVacios(),
    incompletos: [],
    historial: [],
    creada: FECHA,
    actualizada: FECHA,
    pdf: null,
    fechaEmision: null,
    fechaAprobacion: null,
    vence: null,
    descuento: 0,
    flete: 0,
    margenCotizacion: null,
    observaciones: null,
    despacho: null,
    reglas: { ...REGLAS },
    creadaPor: 'Ana',
    emitidaPor: null,
    aprobadaPor: null,
    anuladaPor: null,
    fechaAnulacion: null,
    motivoAnulacion: null,
    reemplazadaPor: null,
    versionCatalogo: null,
    notas: [],
    estadoComercial: 'pendiente',
    estadoOperativo: 'sin_pedido',
    pagos: [],
    comentariosInternos: [],
  };
}

describe('Migración v35: completa el esquema de una base que quedó a medias', () => {
  it('agrega despacho_huella y emisiones_en_curso.numero a una base v34 incompleta y vuelve a guardar', async () => {
    dir = await mkdtemp(join(tmpdir(), 'neltume-v35-'));
    const ruta = join(dir, 'cotizador.sqlite');
    const almacen = new Almacen(dir, ruta);
    await almacen.transaccion((u) => u.guardar(cotizacion('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 951)));

    // Simula la base derivada: versión adelantada, sin las dos columnas de la v29.
    const cruda = new Database(ruta);
    cruda.exec(`
      ALTER TABLE cotizaciones DROP COLUMN despacho_huella;
      ALTER TABLE emisiones_en_curso DROP COLUMN numero;
      PRAGMA user_version = 34;
    `);
    expect(
      (cruda.pragma('table_info(cotizaciones)') as { name: string }[]).some(
        (c) => c.name === 'despacho_huella',
      ),
    ).toBe(false);
    cruda.close();

    const migrada = abrirBaseDatos(ruta, { cachear: false });
    expect(migrada.pragma('user_version', { simple: true })).toBe(VERSION_ESQUEMA);
    expect(
      (migrada.pragma('table_info(cotizaciones)') as { name: string }[]).some(
        (c) => c.name === 'despacho_huella',
      ),
    ).toBe(true);
    expect(
      (migrada.pragma('table_info(emisiones_en_curso)') as { name: string }[]).some(
        (c) => c.name === 'numero',
      ),
    ).toBe(true);
    // Nada queda pendiente: es el mismo esquema que produce una base nueva.
    expect(faltantesEsquema(migrada)).toEqual({ tablas: [], columnas: [], indices: [] });
    // Y lo que antes fallaba ahora guarda.
    await almacen.transaccion((u) => u.guardar(cotizacion('cccccccc-cccc-4ccc-8ccc-ccccccccccc2', 952)));
    expect(new Almacen(dir, ruta).obtener('cccccccc-cccc-4ccc-8ccc-ccccccccccc2')?.numero).toBe(952);
    expect(new Almacen(dir, ruta).obtener('cccccccc-cccc-4ccc-8ccc-ccccccccccc1')?.numero).toBe(951);
    migrada.close();

    // Repetir la apertura no cambia nada.
    const otra = abrirBaseDatos(ruta, { cachear: false });
    expect(otra.pragma('user_version', { simple: true })).toBe(VERSION_ESQUEMA);
    expect(faltantesEsquema(otra)).toEqual({ tablas: [], columnas: [], indices: [] });
    otra.close();
  });

  it('en una base sana no toca nada', async () => {
    dir = await mkdtemp(join(tmpdir(), 'neltume-v35-'));
    const ruta = join(dir, 'cotizador.sqlite');
    const db = abrirBaseDatos(ruta, { cachear: false });
    expect(faltantesEsquema(db)).toEqual({ tablas: [], columnas: [], indices: [] });
    expect(db.pragma('user_version', { simple: true })).toBe(VERSION_ESQUEMA);
    db.close();
  });

  it('una base de una versión más nueva se sigue rechazando', async () => {
    dir = await mkdtemp(join(tmpdir(), 'neltume-v35-'));
    const ruta = join(dir, 'cotizador.sqlite');
    abrirBaseDatos(ruta, { cachear: false }).close();
    const cruda = new Database(ruta);
    cruda.pragma('user_version = 999');
    cruda.close();
    expect(() => abrirBaseDatos(ruta, { cachear: false })).toThrow(/versión de esquema más nueva/);
  });
});
