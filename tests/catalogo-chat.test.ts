import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import { abrirBaseDatos, cerrarBaseDatos } from '../src/servidor/base-datos';
import { guardarCatalogo, RepositorioCatalogoSqlite } from '../src/servidor/repositorio-catalogo';
import { altaPorChat } from '../src/servidor/alta-catalogo';
import { Almacen } from '../src/servidor/almacen';
import { Servicio } from '../src/servidor/servicio';
import type { Resultado } from '../src/servidor/acciones';
import type { Catalogo, Producto } from '../src/catalogo/tipos';
import type { Cotizacion } from '../src/negocio/estado';

const producto = (p: Partial<Producto> = {}): Producto => ({
  codigo: 'MOL-O-3-A',
  modelo: 'MOLCO',
  familia: 'PUERTA',
  tipo: 'PUERTA PANEL',
  madera: 'PINO OREGON',
  medida: '0,80 A 0,85',
  anchoMin: 0.8,
  anchoMax: 0.85,
  largo: 2,
  precioNeto: 100000,
  descripcion: 'MOLCO PINO OREGON 0,80 A 0,85 MT X 2 MT',
  filaOrigen: 4,
  ...p,
});
const catalogo = (): Catalogo => ({
  fuente: 'test.xlsx',
  sha256: 'sha',
  fecha: '2026-01-01T00:00:00.000Z',
  productos: [
    producto(),
    producto({ codigo: 'MOL-O-3-B', medida: '0,90 A 0,95', anchoMin: 0.9, anchoMax: 0.95, precioNeto: 110000, descripcion: 'MOLCO PINO OREGON 0,90 A 0,95 MT X 2 MT', filaOrigen: 5 }),
  ],
});

const dirs: string[] = [];
let db: Database.Database;
afterEach(async () => {
  if (db?.open) db.close();
  cerrarBaseDatos();
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

/** Chat con el catálogo real; el modelo simulado se comporta como el real (las cifras se comprueban). */
async function preparar({ admin = true } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'neltume-catalogo-chat-'));
  dirs.push(dir);
  const ruta = join(dir, 'cotizador.sqlite');
  db = abrirBaseDatos(ruta, { cachear: false });
  guardarCatalogo(db, catalogo());
  const repo = new RepositorioCatalogoSqlite(db);
  const interpretar = vi.fn();
  const servicio = new Servicio(
    repo,
    { interpretar, verificarCifras: true, anclaje: 'avisar' },
    new Almacen(dir, ruta),
    { nombre: 'Paula', email: 'paula@neltume.cl', admin },
    undefined,
    altaPorChat(db, repo, 'usuario-1'),
  );
  const chat = async (mensaje: string, input: Record<string, unknown>) => {
    interpretar.mockResolvedValueOnce({ name: 'gestionar_catalogo', input });
    return servicio.ejecutar({ tipo: 'chat', mensaje });
  };
  /** Lo que hace /api/catalogo con la petición confirmada. */
  const confirmar = (r: Resultado) => {
    const a = r.confirmarAccion!.accion as unknown as Record<string, never>;
    expect(r.confirmarAccion!.destino).toBe('catalogo');
    if (a.tipo === 'editar') return repo.editarProducto(a.codigo, a.cambios);
    if (a.tipo === 'eliminar') return repo.eliminarManual(a.codigo);
    if (a.tipo === 'restaurar') return repo.restaurarProducto(a.codigo);
    if (a.tipo === 'duplicar_modelo') return repo.duplicarModelo(a as never, 'usuario-1');
    if (a.tipo === 'renombrar_modelo') return repo.renombrarModelo(a.anterior, a.nombre);
    throw new Error(`Acción inesperada: ${a.tipo}`);
  };
  return { repo, chat, confirmar };
}
const ultimo = (q: Cotizacion) => q.historial.at(-1)!.texto;
const molco = (extra: Record<string, unknown> = {}) => ({ producto: { modelo: 'MOLCO', madera: 'PINO OREGON', ancho: 0.8, alto: 2 }, ...extra });

describe('gestionar_catalogo en el chat general', () => {
  it('cambia el costo y el precio de venta escritos del producto que calza, sin tocar el otro', async () => {
    const t = await preparar();
    const r = await t.chat('la Molco oregón de 80 a 85 ahora cuesta 105.000 + IVA y véndela a 210.000 + IVA', {
      accion: 'editar_producto',
      ...molco({ costo: { valor: 105000, iva: 'neto' }, venta: { valor: 210000, iva: 'neto' } }),
    });
    expect(r.confirmarAccion).toMatchObject({
      destino: 'catalogo',
      accion: { tipo: 'editar', codigo: 'MOL-O-3-A', cambios: { precioNeto: 105000, precioVenta: 210000 } },
    });
    expect(r.confirmarAccion!.accion).not.toHaveProperty('id');
    expect(r.confirmarAccion!.detalles).toContainEqual({ etiqueta: 'Costo de fábrica sin IVA', valor: '$100.000 → $105.000' });
    // Nada cambia hasta confirmarlo.
    expect(t.repo.buscarPorCodigo('MOL-O-3-A')!.precioNeto).toBe(100000);
    t.confirmar(r);
    expect(t.repo.buscarPorCodigo('MOL-O-3-A')).toMatchObject({ precioNeto: 105000, precioVenta: 210000 });
    expect(t.repo.buscarPorCodigo('MOL-O-3-B')).toMatchObject({ precioNeto: 110000 });
    expect(t.repo.buscarPorCodigo('MOL-O-3-B')).not.toHaveProperty('precioVenta');
  });

  it('con varios productos que calzan pregunta cuál, y no acepta cifras que no están escritas', async () => {
    const t = await preparar();
    let r = await t.chat('la Molco ahora cuesta 105.000', {
      accion: 'editar_producto',
      producto: { modelo: 'MOLCO' },
      costo: { valor: 105000, iva: null },
    });
    expect(r.confirmarAccion).toBeUndefined();
    expect(ultimo(r.cotizacion)).toMatch(/Hay 2 productos que calzan: MOL-O-3-A.*MOL-O-3-B/);
    r = await t.chat('súbele el costo a la Molco oregón de 80', { accion: 'editar_producto', ...molco({ costo: { valor: 120000, iva: 'neto' } }) });
    expect(ultimo(r.cotizacion)).toContain('No encontré escrito el costo nuevo');
  });

  it('ganancia en porcentaje, volver a la de la categoría y un precio fijo que queda fuera de rango', async () => {
    const t = await preparar();
    let r = await t.chat('véndela con 80 % de ganancia', { accion: 'editar_producto', ...molco({ porcentaje: 80 }) });
    expect(r.confirmarAccion!.accion).toMatchObject({ cambios: { precioVenta: 180000 } });
    t.confirmar(r);
    // Bajar el costo a la quinta parte deja el precio fijo por sobre el 500 %: se dice, no se propone.
    r = await t.chat('ahora cuesta 20.000 + IVA', { accion: 'editar_producto', ...molco({ costo: { valor: 20000, iva: 'neto' } }) });
    expect(r.confirmarAccion).toBeUndefined();
    expect(ultimo(r.cotizacion)).toContain('hoy está fijo en $180.000');
    r = await t.chat('vuelve a la ganancia normal', { accion: 'editar_producto', ...molco({ quitarVenta: true }) });
    expect(r.confirmarAccion!.accion).toMatchObject({ cambios: { precioVenta: null } });
    t.confirmar(r);
    expect(t.repo.buscarPorCodigo('MOL-O-3-A')).not.toHaveProperty('precioVenta');
  });

  it('solo se eliminan productos agregados a mano, y se restauran', async () => {
    const t = await preparar();
    let r = await t.chat('borra la Molco oregón de 80', { accion: 'eliminar_producto', ...molco() });
    expect(ultimo(r.cotizacion)).toContain('viene de la planilla');
    const manual = producto({ codigo: 'IA-LICAN', modelo: 'LICAN', madera: 'LENGA', descripcion: 'LICAN LENGA', filaOrigen: 0 });
    t.repo.agregarProductoManual(manual, t.repo.version!);
    r = await t.chat('borra del catálogo la Lican en lenga', { accion: 'eliminar_producto', producto: { modelo: 'Lican', madera: 'lenga' } });
    expect(r.confirmarAccion).toMatchObject({ accion: { tipo: 'eliminar', codigo: 'IA-LICAN' }, peligro: true });
    t.confirmar(r);
    expect(t.repo.buscarPorCodigo('IA-LICAN')).toBeUndefined();
    r = await t.chat('recupera la Lican que borré', { accion: 'restaurar_producto', producto: { modelo: 'LICAN' } });
    t.confirmar(r);
    expect(t.repo.buscarPorCodigo('IA-LICAN')).toMatchObject({ modelo: 'LICAN' });
  });

  it('duplica un modelo con su ajuste de precio; editar y duplicar son de administradoras', async () => {
    let t = await preparar();
    const r = await t.chat('crea el modelo Pucón igual que la Molco, 10 % más caro', {
      accion: 'duplicar_modelo',
      modelo: 'Molco',
      nombre: 'Pucón',
      porcentaje: 10,
    });
    expect(r.confirmarAccion!.accion).toMatchObject({ tipo: 'duplicar_modelo', origen: 'MOLCO', nombre: 'Pucón', factor: 1.1 });
    t.confirmar(r);
    expect(t.repo.modelos()).toContain('PUCÓN');

    t = await preparar({ admin: false });
    let s = await t.chat('crea el modelo Pucón igual que la Molco', { accion: 'duplicar_modelo', modelo: 'Molco', nombre: 'Pucón' });
    expect(ultimo(s.cotizacion)).toContain('cuentas administradoras');
    s = await t.chat('la Molco oregón de 80 ahora cuesta 105.000', { accion: 'editar_producto', ...molco({ costo: { valor: 105000, iva: null } }) });
    expect(s.confirmarAccion).toBeUndefined();
  });
});
