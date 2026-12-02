import { afterEach, describe, expect, it, vi } from 'vitest';
import { accionSchema } from '../src/servidor/esquema-accion';
import { VERSION_OBSOLETA } from '../src/servidor/errores';
import { limpiar, preparar } from './despachos-preparar';

// Despachos (servidor): la acción `logistica_despacho` y lo que suma «Registrar despacho» (fecha de salida, guía y
// seguimiento en un solo evento) y su retroceso (PLAN_DESPACHOS.md §3.1 y §3.2).

vi.mock('../src/servidor/pdf', () => ({
  prepararPdf: vi.fn(async () => {}),
  generarPdf: vi.fn(async () => {}),
  plantilla: vi.fn(async () => '<html/>'),
}));

afterEach(async () => {
  vi.clearAllMocks();
  await limpiar();
});

const ID = '0b6a6f6e-4b8f-4c1d-9a63-2f1f7c2f9a10';
const valida = (extra: Record<string, unknown>) =>
  accionSchema.safeParse({ tipo: 'logistica_despacho', id: ID, actualizada: '2026-12-02T15:00:00.000Z', ...extra }).success;

describe('esquema de logistica_despacho y operacion', () => {
  it('acepta fecha YYYY-MM-DD, guía de hasta 30 y seguimiento de hasta 60, y null para borrar', () => {
    expect(valida({ fechaProgramada: '2026-12-09', guia: 'g'.repeat(30), seguimiento: 's'.repeat(60) })).toBe(true);
    expect(valida({ fechaProgramada: null, guia: null, seguimiento: null })).toBe(true);
    expect(valida({})).toBe(true);
  });

  it('rechaza una fecha mal formada, una guía de 31, un seguimiento de 61, claves de más y sin versión', () => {
    for (const fecha of ['09-12-2026', '2026-13-01', '2026-12-9', 'mañana']) expect(valida({ fechaProgramada: fecha })).toBe(false);
    expect(valida({ guia: 'g'.repeat(31) })).toBe(false);
    expect(valida({ seguimiento: 's'.repeat(61) })).toBe(false);
    expect(valida({ direccion: 'Los Robles 1' })).toBe(false);
    expect(accionSchema.safeParse({ tipo: 'logistica_despacho', id: ID, guia: '1' }).success).toBe(false);
  });

  it('operacion admite fecha, guía y seguimiento con forma válida (el servidor decide el paso)', () => {
    const operacion = (extra: Record<string, unknown>) =>
      accionSchema.safeParse({ tipo: 'operacion', id: ID, actualizada: '2026-12-02T15:00:00.000Z', paso: 'despachada', ...extra }).success;
    expect(operacion({ fecha: '2026-12-01', guia: '123', seguimiento: '456' })).toBe(true);
    expect(operacion({ fecha: '01-12-2026' })).toBe(false);
    expect(operacion({ guia: 'g'.repeat(31) })).toBe(false);
    expect(operacion({ fecha: null })).toBe(false);
  });
});

describe('logistica_despacho', () => {
  it('guarda la fecha programada, la guía y el seguimiento con un evento de antes y después', async () => {
    const t = await preparar();
    let q = await t.pedido();
    q = await t.ejecutar(q, { tipo: 'logistica_despacho', seguimiento: ' 987 ' });
    expect(t.eventos(q).at(-1)).toMatchObject({ tipo: 'logistica_despacho', usuario: 'Paula', detalle: 'Seguimiento: — → 987' });
    q = await t.ejecutar(q, { tipo: 'logistica_despacho', fechaProgramada: '2026-12-09', guia: '12345', seguimiento: null });
    expect(t.eventos(q).at(-1)!.detalle).toBe('Fecha programada: — → 09-12-2026 · Guía: — → 12345 · Seguimiento: 987 → —');
    expect(t.leer(q).despacho).toMatchObject({ fechaProgramada: '2026-12-09', guia: '12345' });
    expect(t.leer(q).despacho).not.toHaveProperty('seguimiento');
    // Lo que no viene no cambia; un texto vacío o en blanco borra.
    q = await t.ejecutar(q, { tipo: 'logistica_despacho', guia: '   ' });
    expect(t.eventos(q).at(-1)!.detalle).toBe('Guía: 12345 → —');
    expect(t.leer(q).despacho).toMatchObject({ fechaProgramada: '2026-12-09' });
    // Crear la logística no toca la dirección ni el transporte, y el valor es el flete emitido.
    expect(t.leer(q).despacho).toMatchObject({ direccion: null, transporte: null, valor: q.flete });
  });

  it('sin cambios responde la cotización sin evento ni nueva versión', async () => {
    const t = await preparar();
    let q = await t.pedido();
    q = await t.ejecutar(q, { tipo: 'logistica_despacho', guia: 'A-1', fechaProgramada: '2026-12-10' });
    const eventos = t.eventos(q).length;
    const r = await t.ejecutar(q, { tipo: 'logistica_despacho', guia: ' A-1 ', fechaProgramada: '2026-12-10', seguimiento: '' });
    expect(r.actualizada).toBe(q.actualizada);
    expect(t.leer(q).actualizada).toBe(q.actualizada);
    expect(t.eventos(q)).toHaveLength(eventos);
    // Borrar lo que no hay tampoco cambia nada.
    const otro = await t.pedido();
    const igual = await t.ejecutar(otro, { tipo: 'logistica_despacho', guia: null, fechaProgramada: null });
    expect(igual.actualizada).toBe(otro.actualizada);
    expect(t.leer(otro).despacho).toEqual(otro.despacho);
  });

  it('exige la versión vigente', async () => {
    const t = await preparar();
    const q = await t.pedido();
    await expect(
      t.servicio.ejecutar({ tipo: 'logistica_despacho', id: q.id, actualizada: '2020-01-01T00:00:00.000Z', guia: '1' }),
    ).rejects.toMatchObject({ status: 409, message: VERSION_OBSOLETA });
  });

  it('rechaza sin aprobar, sin nota vigente y completado', async () => {
    const t = await preparar();
    await expect(t.ejecutar(await t.emitida(), { tipo: 'logistica_despacho', guia: '1' })).rejects.toMatchObject({
      status: 409,
      codigo: 'estado_invalido',
      message: 'Registra la aprobación del cliente antes de continuar.',
    });
    await expect(t.ejecutar(await t.aprobada(), { tipo: 'logistica_despacho', guia: '1' })).rejects.toMatchObject({
      status: 409,
      codigo: 'estado_invalido',
      message: 'El pedido no tiene una nota de pedido vigente.',
    });
    const anulada = await t.cambiar(await t.pedido(), (q) => (q.notas[0].anulada = true));
    await expect(t.ejecutar(anulada, { tipo: 'logistica_despacho', guia: '1' })).rejects.toMatchObject({
      message: 'El pedido no tiene una nota de pedido vigente.',
    });
    let q = await t.lista(await t.pedido());
    q = await t.ejecutar(q, { tipo: 'operacion', paso: 'despachada', despacho: { transporte: 'Starken' } });
    q = await t.ejecutar(q, { tipo: 'operacion', paso: 'completada' });
    await expect(t.ejecutar(q, { tipo: 'logistica_despacho', guia: '1' })).rejects.toMatchObject({
      status: 409,
      codigo: 'estado_invalido',
      message: 'El pedido ya está completado y su despacho no se puede cambiar.',
    });
  });

  it('se permite después de despachada (la guía llega después)', async () => {
    const t = await preparar();
    let q = await t.lista(await t.pedido());
    q = await t.ejecutar(q, { tipo: 'operacion', paso: 'despachada', despacho: { transporte: 'Starken' } });
    q = await t.ejecutar(q, { tipo: 'logistica_despacho', guia: '555' });
    expect(t.leer(q).despacho).toMatchObject({ transporte: 'Starken', guia: '555', fechaSalida: '2026-12-02T12:00:00.000Z' });
  });

  it('la fecha programada puede ser pasada y a lo más un año después de hoy', async () => {
    const t = await preparar();
    let q = await t.pedido();
    q = await t.ejecutar(q, { tipo: 'logistica_despacho', fechaProgramada: '2026-11-20' });
    q = await t.ejecutar(q, { tipo: 'logistica_despacho', fechaProgramada: '2027-12-02' });
    expect(t.leer(q).despacho?.fechaProgramada).toBe('2027-12-02');
    await expect(t.ejecutar(q, { tipo: 'logistica_despacho', fechaProgramada: '2027-12-03' })).rejects.toMatchObject({
      status: 400,
      message: 'La fecha programada no puede ser más de un año después de hoy.',
    });
  });

  it('exige una cuenta administradora', async () => {
    const t = await preparar({ admin: false });
    const q = await t.pedido();
    await expect(t.ejecutar(q, { tipo: 'logistica_despacho', guia: '1' })).rejects.toMatchObject({
      status: 403,
      codigo: 'sin_permiso',
    });
  });
});

describe('registrar el despacho con fecha, guía y seguimiento', () => {
  it('un solo evento con la salida, la guía y el seguimiento; fija la fecha de salida', async () => {
    const t = await preparar();
    let q = await t.lista(await t.pedido());
    q = await t.ejecutar(q, {
      tipo: 'operacion',
      paso: 'despachada',
      despacho: { transporte: 'Starken' },
      fecha: '2026-12-01',
      guia: ' G-1 ',
      seguimiento: 'S-9',
    });
    expect(t.eventos(q).filter((e) => e.tipo === 'despachada')).toHaveLength(1);
    expect(t.eventos(q).at(-1)!.detalle).toBe(
      'Lista para despacho → Despachada · Transportista: Starken · Destino: sin indicar · Salida: 01-12-2026 · Guía: G-1 · Seguimiento: S-9',
    );
    expect(t.leer(q).despacho).toMatchObject({ fechaSalida: '2026-12-01T12:00:00.000Z', guia: 'G-1', seguimiento: 'S-9' });
  });

  it('sin fecha sale hoy; la guía no es obligatoria y la anotada antes se conserva', async () => {
    const t = await preparar();
    let q = await t.lista(await t.pedido());
    q = await t.ejecutar(q, { tipo: 'logistica_despacho', guia: '777' });
    q = await t.ejecutar(q, { tipo: 'operacion', paso: 'despachada', despacho: { transporte: 'Starken' } });
    expect(t.eventos(q).at(-1)!.detalle).toBe(
      'Lista para despacho → Despachada · Transportista: Starken · Destino: sin indicar · Salida: 02-12-2026',
    );
    expect(t.leer(q).despacho).toMatchObject({ fechaSalida: '2026-12-02T12:00:00.000Z', guia: '777' });
  });

  it('sigue exigiendo transportista y rechaza una fecha de salida fuera de rango', async () => {
    const t = await preparar();
    const q = await t.lista(await t.pedido());
    await expect(t.ejecutar(q, { tipo: 'operacion', paso: 'despachada', guia: '1' })).rejects.toThrow(/transportista/);
    const despachar = (fecha: string) =>
      t.ejecutar(q, { tipo: 'operacion', paso: 'despachada', despacho: { transporte: 'Starken' }, fecha });
    await expect(despachar('2026-12-03')).rejects.toMatchObject({
      status: 400,
      message: 'La fecha de salida no puede ser posterior a hoy (02-12-2026).',
    });
    await expect(despachar('2026-11-24')).rejects.toMatchObject({
      status: 400,
      message: 'La fecha de salida no puede ser anterior a la aprobación (25-11-2026).',
    });
    expect(t.leer(q).estadoOperativo).toBe('lista_despacho');
  });

  it('la fecha, la guía y el seguimiento solo van con «despachada»', async () => {
    const t = await preparar();
    const q = await t.pedido();
    for (const extra of [{ fecha: '2026-12-02' }, { guia: '1' }, { seguimiento: null }])
      await expect(t.ejecutar(q, { tipo: 'operacion', paso: 'iniciar_produccion', ...extra })).rejects.toMatchObject({
        status: 400,
        message: 'La fecha, la guía y el seguimiento solo se indican al registrar el despacho.',
      });
    expect(t.leer(q).estadoOperativo).toBe('pedido_generado');
  });
});

describe('volver desde «Despachada»', () => {
  it('borra la fecha de salida y la actividad la recuerda; desde «Completada» la conserva', async () => {
    const t = await preparar();
    let q = await t.lista(await t.pedido());
    q = await t.ejecutar(q, { tipo: 'operacion', paso: 'despachada', despacho: { transporte: 'Starken' }, guia: '9' });
    q = await t.ejecutar(q, { tipo: 'operacion', paso: 'completada' });
    q = await t.ejecutar(q, { tipo: 'retroceder_operacion', motivo: 'Falta la firma' });
    expect(t.eventos(q).at(-1)!.detalle).toBe('Paso operativo anterior: Falta la firma');
    expect(t.leer(q).despacho?.fechaSalida).toBe('2026-12-02T12:00:00.000Z');
    q = await t.ejecutar(q, { tipo: 'retroceder_operacion', motivo: 'El camión no salió' });
    expect(t.eventos(q).at(-1)).toMatchObject({
      tipo: 'modificada',
      detalle: 'Paso operativo anterior: El camión no salió · Fecha de salida borrada (02-12-2026)',
    });
    expect(t.leer(q).estadoOperativo).toBe('lista_despacho');
    expect(t.leer(q).despacho).not.toHaveProperty('fechaSalida');
    // La guía y el transportista quedan: se vuelve a despachar con otra fecha.
    expect(t.leer(q).despacho).toMatchObject({ transporte: 'Starken', guia: '9' });
  });
});
