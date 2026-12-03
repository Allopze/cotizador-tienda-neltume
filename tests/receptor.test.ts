import { afterEach, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Catalogo, Producto, SolicitudItem } from '../src/catalogo/tipos';
import { clienteVacio } from '../src/catalogo/tipos';
import {
  exigeReceptor,
  faltantesReceptor,
  filasReceptor,
  formatearCelular,
  formatearRutReceptor,
  muestraReceptor,
  normalizarCelular,
  normalizarNombreReceptor,
  normalizarRutReceptor,
  receptorCompleto,
} from '../src/negocio/receptor';
import { Almacen, cerrarAlmacen } from '../src/servidor/almacen';
import { Servicio } from '../src/servidor/servicio';
import { plantilla } from '../src/servidor/pdf';
import { RECEPTOR_GUARDADO, RECEPTOR_PRUEBA } from './receptor-prueba';

// «Datos de quien recibe» de la nota de pedido de Panguipulli: reglas, validación en el servidor (no solo en la
// pantalla), lo que se guarda en la nota y lo que no queda en la actividad.

vi.mock('../src/servidor/pdf', () => ({
  prepararPdf: vi.fn(async () => {}),
  generarPdf: vi.fn(async () => {}),
  plantilla: vi.fn(async (_q: unknown, doc: { tipo: string; numero: number }) => `<html><h1>N.º ${doc.numero}</h1>${doc.tipo}</html>`),
}));

describe('reglas de quien recibe', () => {
  it('solo la nota de Panguipulli lo exige', () => {
    expect(exigeReceptor('panguipulli')).toBe(true);
    expect(exigeReceptor('santiago')).toBe(false);
    expect(exigeReceptor(null)).toBe(false);
    expect(exigeReceptor(undefined)).toBe(false);
  });

  it('RUT: valida el dígito verificador y lo guarda sin puntos, con guion y DV en mayúscula', () => {
    expect(normalizarRutReceptor('12.345.678-5')).toBe('12345678-5');
    expect(normalizarRutReceptor(' 12345678 5 ')).toBe('12345678-5');
    expect(normalizarRutReceptor('123456785')).toBe('12345678-5');
    expect(normalizarRutReceptor('8.765.432-k')).toBe(normalizarRutReceptor('8765432K'));
    expect(normalizarRutReceptor('12.345.678-6')).toBeNull();
    expect(normalizarRutReceptor('1-9')).toBeNull();
    expect(normalizarRutReceptor('abc')).toBeNull();
    expect(formatearRutReceptor('12345678-5')).toBe('12.345.678-5');
    expect(formatearRutReceptor('1234567-4')).toBe('1.234.567-4');
  });

  it('teléfono: celular chileno, guardado como +569XXXXXXXX', () => {
    for (const escrito of ['+56 9 8765 4321', '56987654321', '987654321', '9 8765 4321', '(+56) 9-8765-4321'])
      expect(normalizarCelular(escrito), escrito).toBe('+56987654321');
    for (const malo of ['87654321', '+56 2 2345 6789', '+54 9 8765 4321', '9876543210', ''])
      expect(normalizarCelular(malo), malo).toBeNull();
    expect(formatearCelular('+56987654321')).toBe('+56 9 8765 4321');
  });

  it('nombre: sin espacios sobrantes; vacío no cuenta', () => {
    expect(normalizarNombreReceptor('  Ana   María  Soto ')).toBe('Ana María Soto');
    expect(normalizarNombreReceptor('   ')).toBeNull();
  });

  it('completo solo con los tres válidos; dice lo que falta', () => {
    expect(receptorCompleto(RECEPTOR_GUARDADO)).toBe(true);
    expect(receptorCompleto({ ...RECEPTOR_GUARDADO, recibeRut: '12345678-6' })).toBe(false);
    expect(faltantesReceptor(null)).toBe('nombre, RUT y teléfono');
    expect(faltantesReceptor({ recibeNombre: 'Ana' })).toBe('RUT y teléfono');
    expect(faltantesReceptor(RECEPTOR_GUARDADO)).toBe('');
  });

  it('filas impresas: formateadas, o «No informado» en una nota anterior', () => {
    expect(filasReceptor(RECEPTOR_GUARDADO)).toEqual([
      ['Nombre', 'Ana Soto'],
      ['RUT', '11.111.111-1'],
      ['Teléfono', '+56 9 1234 5678'],
    ]);
    expect(filasReceptor({})).toEqual([
      ['Nombre', 'No informado'],
      ['RUT', 'No informado'],
      ['Teléfono', 'No informado'],
    ]);
  });

  it('la sección se muestra con una nota de Panguipulli o, antes de las notas, con un ítem de Panguipulli', () => {
    expect(muestraReceptor({ notas: [], solicitudes: [{ fabrica: null }] })).toBe(false);
    expect(muestraReceptor({ notas: [], solicitudes: [{ fabrica: 'santiago' }, { fabrica: 'panguipulli' }] })).toBe(true);
    expect(muestraReceptor({ notas: [{ fabrica: 'santiago' }], solicitudes: [{ fabrica: 'panguipulli' }] })).toBe(false);
    expect(muestraReceptor({ notas: [{ fabrica: 'panguipulli' }], solicitudes: [] })).toBe(true);
  });
});

const molco: Producto = {
  codigo: 'MOL-O-3-A',
  modelo: 'MOLCO',
  familia: 'PUERTA',
  tipo: 'PUERTA PANEL',
  madera: 'PINO OREGON',
  medida: '0,80 A 0,85',
  anchoMin: 0.8,
  anchoMax: 0.85,
  largo: 2,
  precioNeto: 100_000,
  descripcion: 'MOLCO',
  filaOrigen: 4,
};
const cozcoz: Producto = { ...molco, codigo: 'COZC-PP-080-220', modelo: 'COZ COZ', madera: 'PREPINTADA', precioNeto: 50_000, filaOrigen: 5 };
const catalogo: Catalogo = { fuente: 'test', sha256: 'test', fecha: '2026-01-01', productos: [molco, cozcoz] };
const pedidoMolco: SolicitudItem = { modelo: 'MOLCO', madera: 'PINO OREGON', ancho: 0.82, alto: 2, medida: null, cantidad: 2, tipoMedida: 'hoja' };
const pedidoCozcoz: SolicitudItem = { ...pedidoMolco, modelo: 'COZ COZ', madera: 'PREPINTADA', cantidad: 3 };
const dirs: string[] = [];
afterEach(async () => {
  vi.clearAllMocks();
  vi.useRealTimers();
  for (const dir of dirs.splice(0)) {
    cerrarAlmacen(join(dir, 'cotizador.sqlite'));
    await rm(dir, { recursive: true, force: true });
  }
});

/** Cotización de Molco y Coz Coz aprobada (sin quien recibe) y con el anticipo pagado. */
async function aprobada() {
  const dir = await mkdtemp(join(tmpdir(), 'neltume-receptor-'));
  dirs.push(dir);
  const almacen = new Almacen(dir);
  vi.setSystemTime('2026-09-01T15:00:00.000Z');
  const llm = {
    interpretar: vi.fn().mockResolvedValue({
      name: 'actualizar_cotizacion',
      input: { items: [pedidoMolco, pedidoCozcoz], cliente: { ...clienteVacio(), nombre: 'Constructora Sur' } },
    }),
  };
  const servicio = new Servicio(catalogo, llm, almacen, { nombre: 'Paula', email: 'paula@neltume.cl', admin: true });
  let q = (await servicio.ejecutar({ tipo: 'chat', mensaje: 'cotiza MOLCO y COZ COZ' })).cotizacion;
  const intentar = (accion: Record<string, unknown>) =>
    servicio.ejecutar({ ...accion, id: q.id, actualizada: q.actualizada } as never);
  const ir = async (accion: Record<string, unknown>) => (q = (await intentar(accion)).cotizacion);
  await ir({ tipo: 'emitir' });
  await ir({ tipo: 'aprobar', despacho: { direccion: 'Camino a Coñaripe km 4', transporte: 'Starken' } });
  await ir({ tipo: 'pago', monto: Math.ceil(q.montos.total / 2) });
  const eventos = () =>
    (new Database(join(dir, 'cotizador.sqlite'), { readonly: true })
      .prepare('SELECT detalle FROM eventos WHERE cotizacion_id = ?')
      .all(q.id) as { detalle: string }[]).map((e) => e.detalle);
  return { almacen, ir, intentar, actual: () => q, eventos };
}

const todoA = (fabrica: string) => ({ asignaciones: [0, 1].map((indice) => ({ indice, fabrica })) });

describe('servidor: la nota de Panguipulli exige quien recibe', () => {
  it('sin los datos, rechaza la nota de Panguipulli sin gastar número; con otra fábrica, no los pide', async () => {
    const t = await aprobada();
    await expect(t.intentar({ tipo: 'generar_nota', ...todoA('panguipulli') })).rejects.toMatchObject({
      status: 400,
      codigo: 'receptor_incompleto',
      message: expect.stringContaining('falta nombre, RUT y teléfono'),
    });
    // Dos fábricas: basta que una sea Panguipulli.
    await expect(
      t.intentar({ tipo: 'generar_nota', asignaciones: [{ indice: 0, fabrica: 'panguipulli' }, { indice: 1, fabrica: 'santiago' }] }),
    ).rejects.toMatchObject({ codigo: 'receptor_incompleto' });
    expect(t.actual().notas).toEqual([]);
    const q = await t.ir({ tipo: 'generar_nota', ...todoA('santiago') });
    expect(q.notas).toHaveLength(1);
    expect(q.notas[0].fabrica).toBe('santiago');
    expect(q.notas[0].despacho).not.toHaveProperty('recibeRut');
  });

  it('RUT con dígito verificador incorrecto o un fijo como celular: 400 y nada guardado', async () => {
    const t = await aprobada();
    await expect(
      t.intentar({ tipo: 'despacho', despacho: { ...RECEPTOR_PRUEBA, recibeRut: '11.111.111-2' } }),
    ).rejects.toMatchObject({ status: 400, codigo: 'rut_invalido' });
    await expect(
      t.intentar({ tipo: 'despacho', despacho: { ...RECEPTOR_PRUEBA, recibeTelefono: '+56 2 2345 6789' } }),
    ).rejects.toMatchObject({ status: 400, codigo: 'telefono_invalido' });
    // Nada quedó guardado: la nota sigue sin poder generarse.
    expect(t.almacen.obtener(t.actual().id)!.despacho).not.toHaveProperty('recibeRut');
    await expect(t.intentar({ tipo: 'generar_nota', ...todoA('panguipulli') })).rejects.toMatchObject({
      codigo: 'receptor_incompleto',
    });
  });

  it('con datos válidos los guarda normalizados, la nota de Panguipulli los lleva y la de Santiago no', async () => {
    const t = await aprobada();
    await t.ir({
      tipo: 'despacho',
      despacho: { recibeNombre: '  Ana   María  Soto ', recibeRut: '12.345.678-5', recibeTelefono: '9 8765 4321' },
    });
    const guardado = { recibeNombre: 'Ana María Soto', recibeRut: '12345678-5', recibeTelefono: '+56987654321' };
    expect(t.almacen.obtener(t.actual().id)!.despacho).toMatchObject(guardado);
    const q = await t.ir({
      tipo: 'generar_nota',
      asignaciones: [{ indice: 0, fabrica: 'panguipulli' }, { indice: 1, fabrica: 'santiago' }],
    });
    const leida = t.almacen.obtener(q.id)!;
    const pangui = leida.notas.find((n) => n.fabrica === 'panguipulli')!;
    const santiago = leida.notas.find((n) => n.fabrica === 'santiago')!;
    expect(pangui.despacho).toMatchObject(guardado);
    expect(santiago.despacho).not.toHaveProperty('recibeNombre');
    expect(santiago.despacho).not.toHaveProperty('recibeRut');
    // El documento de cada nota se imprime con su propio despacho (el bloque lo decide la plantilla por la fábrica).
    const docs = vi.mocked(plantilla).mock.calls.map((c) => c[1]).filter((d) => d.tipo === 'nota');
    expect(docs.find((d) => d.fabrica === 'panguipulli')?.despacho).toMatchObject(guardado);
    // Después de generada, cambiar la cotización no toca la nota.
    await t.ir({ tipo: 'despacho', despacho: { recibeNombre: 'Otra Persona' } });
    expect(t.almacen.obtener(q.id)!.notas.find((n) => n.fabrica === 'panguipulli')!.despacho.recibeNombre).toBe('Ana María Soto');
  });

  it('la actividad dice qué cambió de quien recibe sin escribir el RUT ni el teléfono', async () => {
    const t = await aprobada();
    await t.ir({ tipo: 'despacho', despacho: { recibeNombre: 'Ana Soto', recibeRut: '12.345.678-5', recibeTelefono: '987654321' } });
    const detalles = t.eventos().join('\n');
    expect(detalles).toContain('Quien recibe: nombre, RUT, teléfono actualizado');
    for (const dato of ['12345678', '12.345.678', '987654321', '8765', '+569']) expect(detalles).not.toContain(dato);
  });

  it('vaciar un dato lo quita; volver a escribir el mismo valor (con otro formato) no cambia nada', async () => {
    const t = await aprobada();
    await t.ir({ tipo: 'despacho', despacho: RECEPTOR_PRUEBA });
    const version = t.actual().actualizada;
    await t.ir({ tipo: 'despacho', despacho: { recibeRut: '111111111', recibeTelefono: '56912345678' } });
    expect(t.actual().actualizada).toBe(version);
    await t.ir({ tipo: 'despacho', despacho: { recibeTelefono: '' } });
    expect(t.almacen.obtener(t.actual().id)!.despacho).not.toHaveProperty('recibeTelefono');
    await expect(t.intentar({ tipo: 'generar_nota', ...todoA('panguipulli') })).rejects.toMatchObject({
      message: expect.stringContaining('falta teléfono'),
    });
  });
});
