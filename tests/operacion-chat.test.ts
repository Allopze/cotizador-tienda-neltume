import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Catalogo, Producto, SolicitudItem } from '../src/catalogo/tipos';
import { clienteVacio } from '../src/catalogo/tipos';
import type { Cotizacion } from '../src/negocio/estado';
import { Almacen, cerrarAlmacen } from '../src/servidor/almacen';
import { Servicio } from '../src/servidor/servicio';
import { correccionAprobada } from '../src/servidor/chat';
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
const catalogo: Catalogo = { fuente: 'test', sha256: 'test', fecha: '2026-01-01', productos: [molco] };
const pedido: SolicitudItem = { modelo: 'MOLCO', madera: 'PINO OREGON', ancho: 0.82, alto: 2, medida: null, cantidad: 2, tipoMedida: 'hoja' };
const dirs: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const dir of dirs.splice(0)) {
    cerrarAlmacen(join(dir, 'cotizador.sqlite'));
    await rm(dir, { recursive: true, force: true });
  }
});

/** Cotización emitida (o aprobada) y un chat cuyo modelo simulado se comporta como el real: las cifras se comprueban. */
async function preparar({ aprobar = true } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'neltume-operacion-chat-'));
  dirs.push(dir);
  vi.setSystemTime('2026-09-01T15:00:00.000Z');
  const interpretar = vi.fn().mockResolvedValue({
    name: 'actualizar_cotizacion',
    input: { items: [pedido], cliente: { ...clienteVacio(), nombre: 'Ana Soto' } },
  });
  // El pedido inicial se arma sin verificar cifras (sus medidas no están en el mensaje de la prueba).
  const llm = { interpretar, verificarCifras: false, anclaje: 'avisar' as const };
  const servicio = new Servicio(catalogo, llm, new Almacen(dir), { nombre: 'Paula', email: 'paula@neltume.cl', admin: true });
  let q = (await servicio.ejecutar({ tipo: 'chat', mensaje: 'cotiza MOLCO' })).cotizacion;
  const ir = async (accion: Record<string, unknown>) =>
    (q = (await servicio.ejecutar({ ...conReceptor(accion), id: q.id, actualizada: q.actualizada } as never)).cotizacion);
  await ir({ tipo: 'emitir' });
  if (aprobar) await ir({ tipo: 'aprobar' });
  llm.verificarCifras = true;
  const chat = async (mensaje: string, input: Record<string, unknown>) => {
    interpretar.mockResolvedValueOnce({ name: 'gestionar_operacion', input });
    const r = await servicio.ejecutar({ tipo: 'chat', id: q.id, actualizada: q.actualizada, mensaje });
    q = r.cotizacion;
    return r;
  };
  /** Lo que hace la pantalla al confirmar: envía la acción propuesta tal cual. */
  const confirmar = async (r: Resultado) => (q = (await servicio.ejecutar(r.confirmarAccion!.accion as never)).cotizacion);
  return { chat, confirmar, cotizacion: () => q };
}
const ultimo = (q: Cotizacion) => q.historial.at(-1)!.texto;

describe('gestionar_operacion en el chat general', () => {
  it('registra un pago escrito, tras confirmarlo, y lo anula', async () => {
    const t = await preparar();
    const total = t.cotizacion().montos.total;
    let r = await t.chat('el cliente pagó $300.000 por transferencia', {
      accion: 'registrar_pago',
      monto: 300000,
      texto: 'transferencia',
    });
    expect(r.confirmarAccion).toMatchObject({
      accion: { tipo: 'pago', id: t.cotizacion().id, actualizada: r.cotizacion.actualizada, monto: 300000, observacion: 'transferencia' },
      titulo: '¿Registrar el pago?',
      aceptar: 'Registrar pago',
    });
    expect(r.confirmarAccion!.detalles).toContainEqual({
      etiqueta: 'Saldo después del pago',
      valor: `$${(total - 300000).toLocaleString('es-CL')}`,
    });
    // Nada se registra hasta confirmarlo.
    expect(r.cotizacion.pagos ?? []).toEqual([]);
    let q = await t.confirmar(r);
    expect(q.pagos?.map((p) => p.monto)).toEqual([300000]);

    r = await t.chat('anula el pago de 300 mil, fue un error', { accion: 'anular_pago', monto: 300000, texto: 'fue un error' });
    expect(r.confirmarAccion).toMatchObject({ accion: { tipo: 'anular_pago', pagoId: q.pagos![0].id, motivo: 'fue un error' }, peligro: true });
    q = await t.confirmar(r);
    expect(q.pagos ?? []).toEqual([]);
  });

  it('no acepta un monto que no está escrito, ni un pago antes de la aprobación', async () => {
    let t = await preparar();
    let r = await t.chat('el cliente pagó la mitad', { accion: 'registrar_pago', monto: 150000 });
    expect(r.confirmarAccion).toBeUndefined();
    expect(ultimo(r.cotizacion)).toContain('No encontré escrito el monto');
    r = await t.chat('anula el pago de $90.000', { accion: 'anular_pago', monto: 90000 });
    expect(ultimo(r.cotizacion)).toContain('No encontré un pago de $90.000');

    t = await preparar({ aprobar: false });
    r = await t.chat('pagó $300.000', { accion: 'registrar_pago', monto: 300000 });
    expect(r.confirmarAccion).toBeUndefined();
    expect(ultimo(r.cotizacion)).toContain('Primero registra la aprobación del cliente');
  });

  it('guarda los datos de despacho escritos y omite los que la IA completó', async () => {
    const t = await preparar();
    const r = await t.chat('recibe Juan Pérez, RUT 12.345.678-5, cel +56 9 1234 5678, por Starken', {
      accion: 'despacho',
      despacho: {
        transporte: 'Starken',
        recibeNombre: 'Juan Pérez',
        recibeRut: '12345678-5',
        recibeTelefono: '+56912345678',
        direccion: 'Avenida Alemania 123',
      },
    });
    expect(r.confirmarAccion!.accion).toMatchObject({
      tipo: 'despacho',
      despacho: { transporte: 'Starken', recibeNombre: 'Juan Pérez', recibeRut: '12345678-5', recibeTelefono: '+56912345678' },
    });
    expect(r.confirmarAccion!.accion.despacho).not.toHaveProperty('direccion');
    expect(ultimo(r.cotizacion)).toContain('No usé dirección de despacho');
    const q = await t.confirmar(r);
    expect(q.despacho).toMatchObject({ transporte: 'Starken', recibeNombre: 'Juan Pérez', recibeRut: '12345678-5' });
  });

  it('datos de facturación: suma el receptor escrito y marca la factura emitida', async () => {
    const t = await preparar();
    let r = await t.chat('es con factura a Constructora Sur SpA, RUT 76.543.210-3', {
      accion: 'datos_facturacion',
      documento: 'factura',
      receptor: { razonSocial: 'Constructora Sur SpA', rut: '76543210-3' },
    });
    expect(r.confirmarAccion!.accion).toMatchObject({
      tipo: 'datos_facturacion',
      documento: 'factura',
      receptor: { razonSocial: 'Constructora Sur SpA', rut: '76543210-3' },
    });
    await t.confirmar(r);
    r = await t.chat('ya se facturó, factura 1234', { accion: 'marcar_facturada', numeroDocumento: '1234' });
    expect(r.confirmarAccion!.accion).toMatchObject({
      tipo: 'facturacion',
      estado: 'facturada',
      tipoDocumento: 'factura',
      identificadorExterno: '1234',
    });
  });

  it('el estado comercial es de una emitida: en una aprobada lo explica sin proponerlo', async () => {
    let t = await preparar();
    let r = await t.chat('déjala en seguimiento', { accion: 'estado_comercial', estadoComercial: 'seguimiento' });
    expect(r.confirmarAccion).toBeUndefined();
    expect(ultimo(r.cotizacion)).toContain('ya está aprobada por el cliente');
    t = await preparar({ aprobar: false });
    r = await t.chat('el cliente dijo que no', { accion: 'estado_comercial', estadoComercial: 'rechazada' });
    expect(r.confirmarAccion).toMatchObject({ accion: { tipo: 'comercial', estado: 'rechazada' }, peligro: true });
    expect(r.confirmarAccion!.mensaje).toContain('se anula');
  });

  it('en una aprobada, un cambio del pedido se devuelve a la IA; repartir fábricas no', () => {
    const cliente = { name: 'modificar_cotizacion', input: { cliente: { direccion: 'Camino a Coñaripe km 4' } } };
    expect(correccionAprobada(cliente, 'aprobada')).toContain('gestionar_operacion');
    expect(correccionAprobada(cliente, 'borrador')).toBeNull();
    const fabricas = { name: 'modificar_cotizacion', input: { items: [{ indice: 0, cambios: { fabrica: 'santiago' } }] } };
    expect(correccionAprobada(fabricas, 'aprobada')).toBeNull();
  });

  it('propone la nota de pedido, los pasos de la operación y un comentario', async () => {
    const t = await preparar();
    let r = await t.chat('genera la nota de Panguipulli', { accion: 'generar_nota', fabrica: 'panguipulli' });
    expect(r.confirmarAccion!.accion).toMatchObject({ tipo: 'generar_nota', fabrica: 'panguipulli' });
    r = await t.chat('ya salió, guía 98765', { accion: 'avanzar_operacion', paso: 'despachada', guia: '98765', fecha: '2026-09-01' });
    expect(r.confirmarAccion!.accion).toMatchObject({ tipo: 'operacion', paso: 'despachada', guia: '98765', fecha: '2026-09-01' });
    r = await t.chat('vuelve al paso anterior', { accion: 'retroceder_operacion' });
    expect(r.confirmarAccion).toBeUndefined();
    expect(ultimo(r.cotizacion)).toContain('¿Por qué vuelve al paso anterior?');
    r = await t.chat('anota que el cliente pide despacho en la mañana', {
      accion: 'comentario',
      texto: 'el cliente pide despacho en la mañana',
    });
    const q = await t.confirmar(r);
    expect(q.comentariosInternos?.map((c) => c.texto)).toEqual(['el cliente pide despacho en la mañana']);
  });
});
