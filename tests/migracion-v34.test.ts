import Database from 'better-sqlite3';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { abrirBaseDatos, cerrarBaseDatos, VERSION_ESQUEMA } from '../src/servidor/base-datos';
import { TABLAS_PRECIO_VENTA } from '../src/servidor/migraciones-recientes';
import { guardarCatalogo, RepositorioCatalogoSqlite } from '../src/servidor/repositorio-catalogo';
import type { Producto } from '../src/catalogo/tipos';

// v34 agrega `precio_venta` (precio de venta sin IVA fijo de un producto) a los productos y a las líneas guardadas.
// No es destructiva: lo existente queda sin precio fijo y se sigue vendiendo con la ganancia de su categoría.

let dir: string | undefined;
afterEach(async () => {
  cerrarBaseDatos();
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

const molco: Producto = {
  codigo: 'MOL-O-3-A',
  modelo: 'MOLCO',
  familia: 'PUERTA',
  tipo: null,
  madera: 'PINO OREGON',
  medida: '0,80 A 0,85',
  anchoMin: 0.8,
  anchoMax: 0.85,
  largo: 2,
  precioNeto: 100000,
  descripcion: 'MOLCO PINO OREGON 0,80 A 0,85 MT X 2 MT',
  filaOrigen: 4,
};

describe('Migración v33 → v34: precio de venta fijo', () => {
  it('agrega la columna vacía; los productos existentes se leen sin precio fijo', async () => {
    dir = await mkdtemp(join(tmpdir(), 'neltume-v34-'));
    const ruta = join(dir, 'cotizador.sqlite');
    const inicial = abrirBaseDatos(ruta, { cachear: false });
    guardarCatalogo(inicial, { fuente: 'x.xlsx', sha256: 'sha', fecha: '2026-01-01T00:00:00.000Z', productos: [molco] });
    inicial.close();
    // Simula una base v33: sin la columna nueva.
    const cruda = new Database(ruta);
    for (const tabla of TABLAS_PRECIO_VENTA) cruda.exec(`ALTER TABLE ${tabla} DROP COLUMN precio_venta;`);
    cruda.pragma('user_version = 33');
    cruda.close();

    const migrada = abrirBaseDatos(ruta, { cachear: false });
    expect(migrada.pragma('user_version', { simple: true })).toBe(VERSION_ESQUEMA);
    expect(VERSION_ESQUEMA).toBeGreaterThanOrEqual(34);
    for (const tabla of TABLAS_PRECIO_VENTA)
      expect((migrada.pragma(`table_info(${tabla})`) as { name: string }[]).map((c) => c.name)).toContain('precio_venta');
    const leido = new RepositorioCatalogoSqlite(migrada).buscarPorCodigo('MOL-O-3-A')!;
    expect(leido.precioNeto).toBe(100000);
    expect(leido).not.toHaveProperty('precioVenta');
    migrada.close();

    // Repetir la migración no cambia nada.
    const otra = new Database(ruta);
    otra.pragma('user_version = 33');
    otra.close();
    abrirBaseDatos(ruta, { cachear: false }).close();
  });
});
