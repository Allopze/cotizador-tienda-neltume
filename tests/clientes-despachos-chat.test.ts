import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Catalogo, Producto, SolicitudItem } from '../src/catalogo/tipos';
import { clienteVacio } from '../src/catalogo/tipos';
import type { Cotizacion } from '../src/negocio/estado';
import { Almacen, cerrarAlmacen } from '../src/servidor/almacen';
import { abrirBaseDatos } from '../src/servidor/base-datos';
import { Servicio } from '../src/servidor/servicio';
import type { Resultado } from '../src/servidor/acciones';
import { actualizarCliente, crearCliente, eliminarCliente, listarClientesActivos } from '../src/servidor/repositorio-clientes';
import { listarDespachos } from '../src/servidor/repositorio-despachos';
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

/** Una cotización de Ana Soto (RUT 76.543.210-3) y el chat con Clientes y Despachos de la misma base. */
async function preparar({ admin = true } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'neltume-clientes-chat-'));
  dirs.push(dir);
  vi.setSystemTime('2026-09-01T15:00:00.000Z');
  const ruta = join(dir, 'cotizador.sqlite');
  const almacen = new Almacen(dir, ruta);
  const db = abrirBaseDatos(ruta);
  const interpretar = vi.fn().mockResolvedValue({
    name: 'actualizar_cotizacion',
    input: { items: [pedido], cliente: { ...clienteVacio(), nombre: 'Ana Soto', rut: '76.543.210-3', telefono: '+56 9 1111 2222' } },
  });
  const llm = { interpretar, verificarCifras: false, anclaje: 'avisar' as const };
  const servicio = new Servicio(catalogo, llm, almacen, { nombre: 'Paula', email: 'paula@neltume.cl', admin }, undefined, undefined, {
    clientes: () => listarClientesActivos(db),
    despachos: (f) => listarDespachos(db, f),
  });
  let q = (await servicio.ejecutar({ tipo: 'chat', mensaje: 'cotiza MOLCO para Ana Soto' })).cotizacion;
  llm.verificarCifras = true;
  const ir = async (accion: Record<string, unknown>) =>
    (q = (await servicio.ejecutar({ ...conReceptor(accion), id: q.id, actualizada: q.actualizada } as never)).cotizacion);
  const chat = async (mensaje: string, name: string, input: Record<string, unknown>) => {
    interpretar.mockResolvedValueOnce({ name, input });
    const r = await servicio.ejecutar({ tipo: 'chat', id: q.id, actualizada: q.actualizada, mensaje });
    q = r.cotizacion;
    return r;
  };
  /** Lo que hace /api/clientes con la petición confirmada (sin `tipo`). */
  const confirmar = (r: Resultado) => {
    const c = r.confirmarAccion!;
    expect(c.destino).toBe('clientes');
    const cuerpo = { ...(c.accion as unknown as Record<string, never>) };
    delete cuerpo.tipo;
    if (c.metodo === 'POST') return crearCliente(db, cuerpo as never, 'paula@neltume.cl');
    const { id, actualizado, ...entrada } = cuerpo as Record<string, never>;
    if (c.metodo === 'PATCH') return actualizarCliente(db, id, entrada as never, 'paula@neltume.cl', { actualizado });
    return eliminarCliente(db, id, 'paula@neltume.cl', { actualizado });
  };
  return { chat, confirmar, ir, db };
}
const ultimo = (q: Cotizacion) => q.historial.at(-1)!.texto;
const cliente = (name = 'gestionar_cliente') => name;

describe('clientes frecuentes por chat', () => {
  it('registra el cliente de la cotización, no lo duplica y lo consulta', async () => {
    const t = await preparar();
    let r = await t.chat('guarda este cliente', cliente(), { accion: 'registrar', desdeCotizacion: true });
    expect(r.confirmarAccion).toMatchObject({
      destino: 'clientes',
      metodo: 'POST',
      accion: { nombre: 'Ana Soto', rut: '76.543.210-3', telefono: '+56 9 1111 2222' },
    });
    expect(listarClientesActivos(t.db)).toEqual([]);
    t.confirmar(r);
    expect(listarClientesActivos(t.db).map((c) => c.nombre)).toEqual(['Ana Soto']);

    r = await t.chat('guarda este cliente', cliente(), { accion: 'registrar', desdeCotizacion: true });
    expect(r.confirmarAccion).toBeUndefined();
    expect(ultimo(r.cotizacion)).toContain('Ya está registrado');
    r = await t.chat('¿cuál es el teléfono de Ana Soto?', cliente(), { accion: 'consultar', cliente: { nombre: 'ana soto' } });
    expect(ultimo(r.cotizacion)).toContain('teléfono +56 9 1111 2222');
  });

  it('cambia solo los datos escritos, y eliminar es de administradoras', async () => {
    let t = await preparar();
    crearCliente(t.db, { nombre: 'Constructora Sur SpA', rut: '76.111.111-6' }, null);
    let r = await t.chat('cambia el teléfono de Constructora Sur a +56 9 8765 4321', cliente(), {
      accion: 'editar',
      cliente: { nombre: 'Constructora Sur' },
      datos: { telefono: '+56987654321', correo: 'contacto@sur.cl' },
    });
    expect(r.confirmarAccion).toMatchObject({ metodo: 'PATCH', accion: { nombre: 'Constructora Sur SpA', telefono: '+56987654321' } });
    expect(r.confirmarAccion!.accion.correo ?? null).toBeNull();
    expect(ultimo(r.cotizacion)).toContain('No usé correo');
    t.confirmar(r);
    expect(listarClientesActivos(t.db).find((c) => c.rut)?.telefono).toContain('8765');

    r = await t.chat('borra a Constructora Sur de los clientes', cliente(), { accion: 'eliminar', cliente: { rut: '76111111-6' } });
    expect(r.confirmarAccion).toMatchObject({ metodo: 'DELETE', peligro: true });
    t.confirmar(r);
    expect(listarClientesActivos(t.db)).toEqual([]);

    t = await preparar({ admin: false });
    crearCliente(t.db, { nombre: 'Constructora Sur SpA' }, null);
    r = await t.chat('borra a Constructora Sur', cliente(), { accion: 'eliminar', cliente: { nombre: 'Constructora Sur' } });
    expect(r.confirmarAccion).toBeUndefined();
    expect(ultimo(r.cotizacion)).toContain('cuentas administradoras');
  });
});

describe('Despachos por chat', () => {
  it('lista los pedidos con los filtros dichos y entrega el Excel; solo administradoras', async () => {
    const t = await preparar();
    await t.ir({ tipo: 'emitir' });
    const q = await t.ir({ tipo: 'aprobar' });
    await t.ir({ tipo: 'pago', monto: Math.ceil(q.montos.total / 2), fecha: '2026-09-01' });
    await t.ir({ tipo: 'generar_nota', asignaciones: [{ indice: 0, fabrica: 'panguipulli' }] });

    let r = await t.chat('¿qué despachos tengo?', 'consultar_despachos', {});
    expect(ultimo(r.cotizacion)).toMatch(new RegExp(`Hay 1 pedido:\\n• N° ${q.numero} · Ana Soto`));
    r = await t.chat('¿cuáles están atrasados?', 'consultar_despachos', { atrasados: true });
    expect(ultimo(r.cotizacion)).toBe('No hay pedidos atrasados.');
    r = await t.chat('descárgame en Excel los de Panguipulli', 'consultar_despachos', { fabrica: 'panguipulli', exportar: true });
    expect(r.descargar).toEqual({
      ruta: 'api/despachos',
      parametros: { fabrica: 'panguipulli', formato: 'xlsx' },
      nombre: 'despachos.xlsx',
    });

    const otra = await preparar({ admin: false });
    r = await otra.chat('¿qué despachos tengo?', 'consultar_despachos', {});
    expect(ultimo(r.cotizacion)).toContain('cuentas administradoras');
  });
});
