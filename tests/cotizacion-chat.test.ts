import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Catalogo, Producto, SolicitudItem } from '../src/catalogo/tipos';
import { clienteVacio } from '../src/catalogo/tipos';
import type { Cotizacion } from '../src/negocio/estado';
import { Almacen, cerrarAlmacen } from '../src/servidor/almacen';
import { Servicio } from '../src/servidor/servicio';
import type { Resultado } from '../src/servidor/acciones';
import { conReceptor } from './receptor-prueba';

vi.mock('../src/servidor/pdf', () => ({
  prepararPdf: vi.fn(async () => {}),
  generarPdf: vi.fn(async () => {}),
  plantilla: vi.fn(async () => '<html></html>'),
}));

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
const cozcoz: Producto = { ...molco, codigo: 'COZC-PP-080-220', modelo: 'COZ COZ', madera: 'PREPINTADA', precioNeto: 50_000, descripcion: 'COZ COZ PREPINTADA', filaOrigen: 5 };
const catalogo: Catalogo = { fuente: 'test', sha256: 'test', fecha: '2026-01-01', productos: [molco, cozcoz] };
const pedidoMolco: SolicitudItem = { modelo: 'MOLCO', madera: 'PINO OREGON', ancho: 0.82, alto: 2, medida: null, cantidad: 2, tipoMedida: 'hoja' };
const pedidoCozcoz: SolicitudItem = { ...pedidoMolco, modelo: 'COZ COZ', madera: 'PREPINTADA', cantidad: 3 };
const dirs: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const dir of dirs.splice(0)) {
    cerrarAlmacen(join(dir, 'cotizador.sqlite'));
    await rm(dir, { recursive: true, force: true });
  }
});

/** Borrador con Molco y Coz Coz; `estado` lo emite o lo aprueba. Las cifras del chat se comprueban como con la IA real. */
async function preparar({ estado = 'borrador', admin = true }: { estado?: 'borrador' | 'emitida' | 'aprobada'; admin?: boolean } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'neltume-cotizacion-chat-'));
  dirs.push(dir);
  vi.setSystemTime('2026-09-01T15:00:00.000Z');
  const interpretar = vi.fn().mockResolvedValue({
    name: 'actualizar_cotizacion',
    input: { items: [pedidoMolco, pedidoCozcoz], cliente: { ...clienteVacio(), nombre: 'Ana Soto' } },
  });
  const llm = { interpretar, verificarCifras: false, anclaje: 'avisar' as const };
  const servicio = new Servicio(catalogo, llm, new Almacen(dir), { nombre: 'Paula', email: 'paula@neltume.cl', admin });
  let q = (await servicio.ejecutar({ tipo: 'chat', mensaje: 'cotiza MOLCO y COZ COZ' })).cotizacion;
  const ir = async (accion: Record<string, unknown>) =>
    (q = (await servicio.ejecutar({ ...conReceptor(accion), id: q.id, actualizada: q.actualizada } as never)).cotizacion);
  if (estado !== 'borrador') await ir({ tipo: 'emitir' });
  if (estado === 'aprobada') await ir({ tipo: 'aprobar' });
  llm.verificarCifras = true;
  const chat = async (mensaje: string, input: Record<string, unknown>) => {
    interpretar.mockResolvedValueOnce({ name: 'gestionar_cotizacion', input });
    const r = await servicio.ejecutar({ tipo: 'chat', id: q.id, actualizada: q.actualizada, mensaje });
    q = r.cotizacion;
    return r;
  };
  /** Lo que hace la pantalla al confirmar: envía la acción propuesta tal cual. */
  const confirmar = async (r: Resultado) => {
    const d = await servicio.ejecutar(r.confirmarAccion!.accion as never);
    q = d.cotizacion;
    return d;
  };
  return { chat, confirmar };
}
const ultimo = (q: Cotizacion) => q.historial.at(-1)!.texto;

describe('gestionar_cotizacion en el chat general', () => {
  it('fija la ganancia escrita de un ítem o de toda la cotización, y la restaura', async () => {
    const t = await preparar();
    let r = await t.chat('ponle 40 % de ganancia a la Molco', { accion: 'ganancia', indices: [0], porcentaje: 40 });
    expect(r.confirmarAccion!.accion).toMatchObject({ tipo: 'editar', items: [{ indice: 0, cambios: { margen: 0.4 } }] });
    expect(r.confirmarAccion!.mensaje).toContain('El ítem 1');
    let q = (await t.confirmar(r)).cotizacion;
    expect(q.montos.lineas[0]).toMatchObject({ precioUnitario: 140000, margenPersonalizado: true });

    r = await t.chat('30 % de ganancia en toda la cotización', { accion: 'ganancia', porcentaje: 30 });
    expect(r.confirmarAccion!.accion).toMatchObject({ tipo: 'editar', margenCotizacion: 0.3 });
    q = (await t.confirmar(r)).cotizacion;
    expect(q.margenCotizacion).toBe(0.3);
    // La línea con ganancia propia la conserva.
    expect(q.montos.lineas[0].precioUnitario).toBe(140000);

    r = await t.chat('vuelve a la ganancia normal', { accion: 'ganancia', restaurar: true });
    q = (await t.confirmar(r)).cotizacion;
    expect(q.margenCotizacion ?? null).toBeNull();

    // Una ganancia que no está escrita no se aplica.
    r = await t.chat('súbele la ganancia a la Coz Coz', { accion: 'ganancia', indices: [1], porcentaje: 50 });
    expect(r.confirmarAccion).toBeUndefined();
    expect(ultimo(r.cotizacion)).toContain('No encontré escrita la ganancia');
  });

  it('mueve un ítem y propone emitir con el diálogo de emisión', async () => {
    const t = await preparar();
    let r = await t.chat('pon la Coz Coz primero', { accion: 'reordenar', indice: 1, hasta: 0 });
    let q = (await t.confirmar(r)).cotizacion;
    expect(q.solicitudes.map((s) => s.modelo)).toEqual(['COZ COZ', 'MOLCO']);

    r = await t.chat('emítela', { accion: 'emitir' });
    expect(r.confirmarAccion!.accion).toMatchObject({ tipo: 'emitir', id: q.id, actualizada: r.cotizacion.actualizada });
    expect(ultimo(r.cotizacion)).toContain('Abro la emisión');
    q = (await t.confirmar(r)).cotizacion;
    expect(q).toMatchObject({ estado: 'emitida', numero: expect.any(Number) });
  });

  it('duplica sin versión, anula con motivo y deshace una aprobación', async () => {
    let t = await preparar({ estado: 'aprobada' });
    let r = await t.chat('duplícala', { accion: 'duplicar' });
    expect(r.confirmarAccion!.accion).not.toHaveProperty('actualizada');
    const original = r.cotizacion.id;
    const copia = (await t.confirmar(r)).cotizacion;
    expect(copia).toMatchObject({ estado: 'borrador', numero: null });
    expect(copia.id).not.toBe(original);

    t = await preparar({ estado: 'aprobada' });
    r = await t.chat('la aprobé por error', { accion: 'desaprobar' });
    expect(r.confirmarAccion).toMatchObject({ peligro: true });
    expect((await t.confirmar(r)).cotizacion.estado).toBe('emitida');
    r = await t.chat('anúlala, el cliente compró en otro lado', { accion: 'anular', texto: 'el cliente compró en otro lado' });
    expect(r.confirmarAccion!.accion).toMatchObject({ tipo: 'anular', motivo: 'el cliente compró en otro lado' });
    expect((await t.confirmar(r)).cotizacion.estado).toBe('anulada');
  });

  it('elimina un borrador y respeta lo que cada estado y cuenta permite', async () => {
    let t = await preparar();
    let r = await t.chat('anúlala', { accion: 'anular' });
    expect(ultimo(r.cotizacion)).toContain('Un borrador no se anula');
    r = await t.chat('bórrala', { accion: 'eliminar' });
    expect((await t.confirmar(r)).eliminada).toBe(true);

    t = await preparar({ estado: 'emitida', admin: false });
    r = await t.chat('vuelve a generar el PDF', { accion: 'regenerar_pdf', documento: 'cotizacion' });
    expect(r.confirmarAccion).toBeUndefined();
    expect(ultimo(r.cotizacion)).toContain('cuentas administradoras');
    r = await t.chat('bórrala', { accion: 'eliminar' });
    expect(ultimo(r.cotizacion)).toContain('solo un borrador se elimina');
  });
});
