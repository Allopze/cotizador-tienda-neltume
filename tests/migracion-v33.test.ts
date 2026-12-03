import Database from 'better-sqlite3';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { clienteVacio } from '../src/catalogo/tipos';
import type { Cotizacion } from '../src/negocio/estado';
import { montosVacios, REGLAS } from '../src/negocio/precios';
import { Almacen } from '../src/servidor/almacen';
import { abrirBaseDatos, cerrarBaseDatos, VERSION_ESQUEMA } from '../src/servidor/base-datos';
import { COLUMNAS_RECEPTOR } from '../src/servidor/despacho-bd';
import { RECEPTOR_GUARDADO } from './receptor-prueba';

// v33 agrega los datos de quien recibe a `cotizaciones` (despacho_recibe_*) y a `notas_pedido` (recibe_*). No es
// destructiva: las cotizaciones y las notas existentes quedan con esos campos vacíos y se siguen leyendo.

let dir: string | undefined;
afterEach(async () => {
  cerrarBaseDatos();
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

const FECHA = '2026-11-20T12:00:00.000Z';
const ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
function conNota(): Cotizacion {
  const despacho = { direccion: 'Camino a Coñaripe km 4', transporte: 'Starken', entregaComprometida: null, destino: 'Panguipulli', valor: 0 };
  return {
    id: ID,
    numero: 901,
    estado: 'aprobada',
    cliente: { ...clienteVacio(), nombre: 'Constructora Sur' },
    solicitudes: [],
    montos: montosVacios(),
    incompletos: [],
    historial: [],
    creada: FECHA,
    actualizada: FECHA,
    pdf: 'cotizacion-901.pdf',
    fechaEmision: FECHA,
    fechaAprobacion: FECHA,
    vence: null,
    descuento: 0,
    flete: 0,
    observaciones: null,
    despacho,
    reglas: { ...REGLAS },
    creadaPor: 'Ana',
    emitidaPor: 'Ana',
    aprobadaPor: 'Ana',
    anuladaPor: null,
    fechaAnulacion: null,
    motivoAnulacion: null,
    reemplazadaPor: null,
    versionCatalogo: null,
    notas: [
      {
        numero: 577,
        fabrica: 'panguipulli',
        pdf: 'nota-pedido-panguipulli-577.pdf',
        montos: montosVacios(),
        fecha: FECHA,
        despacho,
        observaciones: null,
        anulada: false,
        inicioProduccion: null,
        terminoProduccion: null,
      },
    ],
    estadoComercial: 'vendida',
    estadoOperativo: 'pedido_generado',
    pagos: [],
    comentariosInternos: [],
  };
}

describe('Migración v32 → v33: datos de quien recibe', () => {
  it('agrega columnas vacías; la nota antigua de Panguipulli se sigue abriendo, sin esos datos', async () => {
    dir = await mkdtemp(join(tmpdir(), 'neltume-v33-'));
    const ruta = join(dir, 'cotizador.sqlite');
    abrirBaseDatos(ruta, { cachear: false }).close();
    await new Almacen(dir, ruta).transaccion((u) => u.guardar(conNota()));
    // Simula una base v32: sin las columnas nuevas.
    const cruda = new Database(ruta);
    for (const col of COLUMNAS_RECEPTOR) {
      cruda.exec(`ALTER TABLE cotizaciones DROP COLUMN despacho_${col};`);
      cruda.exec(`ALTER TABLE notas_pedido DROP COLUMN ${col};`);
    }
    cruda.pragma('user_version = 32');
    cruda.close();

    const migrada = abrirBaseDatos(ruta, { cachear: false });
    expect(migrada.pragma('user_version', { simple: true })).toBe(VERSION_ESQUEMA);
    expect(VERSION_ESQUEMA).toBeGreaterThanOrEqual(33);
    const columnas = (tabla: string) => (migrada.pragma(`table_info(${tabla})`) as { name: string }[]).map((c) => c.name);
    for (const col of COLUMNAS_RECEPTOR) {
      expect(columnas('cotizaciones')).toContain(`despacho_${col}`);
      expect(columnas('notas_pedido')).toContain(col);
    }
    migrada.close();

    const leida = new Almacen(dir, ruta).obtener(ID)!;
    expect(leida.notas).toHaveLength(1);
    expect(leida.notas[0].despacho).toEqual({
      direccion: 'Camino a Coñaripe km 4',
      transporte: 'Starken',
      entregaComprometida: null,
      destino: 'Panguipulli',
      valor: 0,
    });
    expect(leida.despacho).not.toHaveProperty('recibeNombre');

    // Repetir la migración no cambia nada.
    const otra = new Database(ruta);
    otra.pragma('user_version = 32');
    otra.close();
    abrirBaseDatos(ruta, { cachear: false }).close();
    expect(new Almacen(dir, ruta).obtener(ID)!.notas[0].despacho).not.toHaveProperty('recibeRut');
  });

  it('guarda y lee quien recibe en la cotización y en la nota', async () => {
    dir = await mkdtemp(join(tmpdir(), 'neltume-v33-'));
    const ruta = join(dir, 'cotizador.sqlite');
    abrirBaseDatos(ruta, { cachear: false });
    const q = conNota();
    q.despacho = { ...q.despacho!, ...RECEPTOR_GUARDADO };
    q.notas[0].despacho = { ...q.notas[0].despacho, ...RECEPTOR_GUARDADO };
    const almacen = new Almacen(dir, ruta);
    await almacen.transaccion((u) => u.guardar(q));
    const leida = new Almacen(dir, ruta).obtener(ID)!;
    expect(leida.despacho).toMatchObject(RECEPTOR_GUARDADO);
    expect(leida.notas[0].despacho).toMatchObject(RECEPTOR_GUARDADO);
  });
});
