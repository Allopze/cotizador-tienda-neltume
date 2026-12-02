import Database from 'better-sqlite3';
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Almacen } from '../src/servidor/almacen';
import { abrirBaseDatos, cerrarBaseDatos, VERSION_ESQUEMA } from '../src/servidor/base-datos';
import { COLUMNAS_LOGISTICA } from '../src/servidor/despacho-bd';
import { restaurarRespaldo } from '../scripts/lib/restauracion';
import { clienteVacio } from '../src/catalogo/tipos';
import { montosVacios, REGLAS } from '../src/negocio/precios';
import type { Cotizacion, Despacho, EstadoOperativo } from '../src/negocio/estado';

const raiz = process.cwd();
const tsx = join(raiz, 'node_modules', '.bin', 'tsx');
let dir: string | undefined;

afterEach(async () => {
  cerrarBaseDatos();
  vi.unstubAllEnvs();
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

async function tempDir() {
  dir = await mkdtemp(join(tmpdir(), 'neltume-v32-'));
  return dir;
}

const FECHA = '2026-11-20T12:00:00.000Z';
function aprobada(id: string, numero: number, estadoOperativo: EstadoOperativo, despacho: Despacho | null): Cotizacion {
  return {
    id,
    numero,
    estado: 'aprobada',
    cliente: { ...clienteVacio(), nombre: `Cliente ${numero}` },
    solicitudes: [],
    montos: montosVacios(),
    incompletos: [],
    historial: [],
    creada: FECHA,
    actualizada: FECHA,
    pdf: null,
    fechaEmision: FECHA,
    fechaAprobacion: FECHA,
    vence: null,
    descuento: 0,
    flete: 0,
    margenCotizacion: null,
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
    notas: [],
    estadoComercial: 'aprobada',
    estadoOperativo,
    pagos: [],
    comentariosInternos: [],
  };
}

const DESPACHADA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const SIN_EVENTO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const LISTA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';

describe('Migración v31 → v32: logística de Despachos', () => {
  it('agrega las columnas, conserva los datos y toma la salida del último evento «despachada»', async () => {
    const base = await tempDir();
    const ruta = join(base, 'cotizador.sqlite');
    abrirBaseDatos(ruta, { cachear: false }).close();
    const almacen = new Almacen(base, ruta);
    const despacho: Despacho = { direccion: 'Los Robles 1', transporte: 'Starken', entregaComprometida: null, destino: 'Temuco', valor: 0 };
    await almacen.transaccion((u) => {
      u.guardar(aprobada(DESPACHADA, 801, 'despachada', despacho));
      u.guardar(aprobada(SIN_EVENTO, 802, 'completada', despacho));
      u.guardar(aprobada(LISTA, 803, 'lista_despacho', despacho));
    });
    // Un despacho registrado, deshecho y vuelto a registrar: vale el último.
    const cruda = new Database(ruta);
    const evento = cruda.prepare('INSERT INTO eventos (cotizacion_id, fecha, usuario, tipo, detalle) VALUES (?, ?, ?, ?, ?)');
    evento.run(DESPACHADA, '2026-11-25T15:00:00.000Z', 'Ana', 'despachada', 'Lista para despacho → Despachada');
    evento.run(DESPACHADA, '2026-11-27T16:30:00.000Z', 'Ana', 'despachada', 'Lista para despacho → Despachada');
    evento.run(LISTA, '2026-11-26T10:00:00.000Z', 'Ana', 'despachada', 'Registrado y deshecho');
    // Simula una base v31: sin las columnas de logística.
    for (const col of COLUMNAS_LOGISTICA) cruda.exec(`ALTER TABLE cotizaciones DROP COLUMN ${col};`);
    cruda.pragma('user_version = 31');
    cruda.close();

    const migrada = abrirBaseDatos(ruta, { cachear: false });
    expect(migrada.pragma('user_version', { simple: true })).toBe(VERSION_ESQUEMA);
    expect(VERSION_ESQUEMA).toBeGreaterThanOrEqual(32);
    const columnas = (migrada.pragma('table_info(cotizaciones)') as { name: string }[]).map((c) => c.name);
    for (const col of COLUMNAS_LOGISTICA) expect(columnas).toContain(col);
    migrada.close();

    const leida = new Almacen(base, ruta);
    expect(leida.obtener(DESPACHADA)?.despacho).toEqual({ ...despacho, fechaSalida: '2026-11-27T16:30:00.000Z' });
    // Completada sin evento: sin salida conocida.
    expect(leida.obtener(SIN_EVENTO)?.despacho?.fechaSalida).toBeUndefined();
    // Aún no despachada: el evento suelto no cuenta.
    expect(leida.obtener(LISTA)?.despacho?.fechaSalida).toBeUndefined();
    expect(leida.obtener(LISTA)?.despacho?.transporte).toBe('Starken');

    // Repetir la migración no cambia nada.
    const otra = new Database(ruta);
    otra.pragma('user_version = 31');
    otra.close();
    abrirBaseDatos(ruta, { cachear: false }).close();
    expect(new Almacen(base, ruta).obtener(DESPACHADA)?.despacho?.fechaSalida).toBe('2026-11-27T16:30:00.000Z');
  });

  it('guarda y lee la fecha programada, la guía, el seguimiento y la salida; vacíos no cambian la forma', async () => {
    const base = await tempDir();
    const ruta = join(base, 'cotizador.sqlite');
    abrirBaseDatos(ruta, { cachear: false });
    const almacen = new Almacen(base, ruta);
    const completo: Despacho = {
      direccion: 'Av. Alemania 100',
      transporte: 'Pullman Cargo',
      entregaComprometida: 'Lunes',
      destino: 'Valdivia',
      valor: 0,
      fechaProgramada: '2026-12-09',
      guia: '12345',
      seguimiento: 'PC-998877',
      fechaSalida: '2026-12-09T12:00:00.000Z',
    };
    await almacen.transaccion((u) => {
      u.guardar(aprobada(DESPACHADA, 811, 'despachada', completo));
      u.guardar(aprobada(LISTA, 812, 'lista_despacho', { direccion: 'Calle 1', transporte: null, entregaComprometida: null, destino: null, valor: 0 }));
    });
    expect(almacen.obtener(DESPACHADA)?.despacho).toEqual(completo);
    expect(Object.keys(almacen.obtener(LISTA)!.despacho!)).toEqual(['direccion', 'transporte', 'entregaComprometida', 'destino', 'valor']);
  });

  it('respaldar → restaurar conserva la logística del despacho', async () => {
    const base = await tempDir();
    const datos = join(base, 'data');
    const entorno = {
      NELTUME_DATA_DIR: datos,
      NELTUME_DB_PATH: join(datos, 'cotizador.sqlite'),
      NELTUME_CATALOGO_CONFIG: join(base, 'config', 'catalogo.json'),
      NELTUME_RESPALDO_DIR: join(base, 'respaldos'),
    };
    for (const [k, v] of Object.entries(entorno)) vi.stubEnv(k, v);
    mkdirSync(join(base, 'config'));
    mkdirSync(datos, { recursive: true });
    abrirBaseDatos(entorno.NELTUME_DB_PATH);
    const logistica = { fechaProgramada: '2026-12-10', guia: 'G-77', seguimiento: 'S-1', fechaSalida: '2026-12-10T12:00:00.000Z' };
    await new Almacen(datos, entorno.NELTUME_DB_PATH).transaccion((u) =>
      u.guardar(aprobada(DESPACHADA, 821, 'despachada', { direccion: 'Calle 2', transporte: 'Starken', entregaComprometida: null, destino: null, valor: 0, ...logistica })),
    );
    cerrarBaseDatos();

    const r = spawnSync(tsx, ['scripts/respaldar.ts'], { cwd: raiz, env: { ...process.env, ...entorno }, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    const carpeta = r.stdout.match(/^Respaldo en ([^:]+):/m)![1];

    const db = abrirBaseDatos();
    db.prepare('UPDATE cotizaciones SET despacho_guia = NULL, despacho_seguimiento = NULL WHERE id = ?').run(DESPACHADA);
    cerrarBaseDatos();
    await restaurarRespaldo(carpeta);

    abrirBaseDatos();
    const recuperada = new Almacen(datos, entorno.NELTUME_DB_PATH).obtener(DESPACHADA);
    expect(recuperada?.despacho).toMatchObject(logistica);
  });
});
