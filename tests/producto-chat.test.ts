import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import { abrirBaseDatos, cerrarBaseDatos } from '../src/servidor/base-datos';
import { guardarCatalogo, RepositorioCatalogoSqlite } from '../src/servidor/repositorio-catalogo';
import { altaPorChat, ServicioAltaCatalogo } from '../src/servidor/alta-catalogo';
import { Almacen } from '../src/servidor/almacen';
import { Servicio } from '../src/servidor/servicio';
import { cotizar, margenEstandar, MARGENES_INICIALES, precioCatalogo, REGLAS } from '../src/negocio/precios';
import type { Catalogo, Producto } from '../src/catalogo/tipos';
import type { LLM } from '../src/asistente/llm';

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
  productos: [producto()],
});
const reglas = { ...REGLAS, margenes: MARGENES_INICIALES };

describe('precio de venta fijo del producto', () => {
  const lican = producto({ codigo: 'IA-1', modelo: 'LICAN', madera: 'LENGA', precioNeto: 18200, precioVenta: 36400 });

  it('reemplaza la ganancia de la categoría, exacto y sin redondeos', () => {
    expect(precioCatalogo(lican, reglas)).toEqual({ precio: 36400, margen: 1 });
    expect(margenEstandar(lican, reglas)).toBe(1);
    // Un costo que no da un porcentaje redondo: el precio sigue siendo el escrito.
    const raro = { ...lican, precioNeto: 12345, precioVenta: 20000 };
    expect(precioCatalogo(raro, reglas).precio).toBe(20000);
    expect(cotizar([{ producto: raro, cantidad: 3 }], reglas).lineas[0]).toMatchObject({
      precioUnitario: 20000,
      total: 60000,
      margenPersonalizado: false,
    });
  });

  it('sin precio fijo, o con uno fuera del rango permitido, usa la categoría', () => {
    const sinFijo = { ...lican, precioVenta: undefined };
    expect(precioCatalogo(sinFijo, reglas)).toEqual({ precio: 28210, margen: 0.55 });
    // Más de 500 % de ganancia no vale: no se usa el precio fijo.
    expect(precioCatalogo({ ...lican, precioVenta: 200000 }, reglas).precio).toBe(28210);
  });

  it('el margen de la línea o de la cotización sigue mandando sobre el precio fijo', () => {
    expect(cotizar([{ producto: lican, cantidad: 1, margen: 0.5 }], reglas).lineas[0].precioUnitario).toBe(27300);
    expect(cotizar([{ producto: lican, cantidad: 1 }], reglas, { margenCotizacion: 0.25 }).lineas[0].precioUnitario).toBe(22750);
    expect(cotizar([{ producto: lican, cantidad: 1, precioUnitario: 40000 }], reglas).lineas[0].precioUnitario).toBe(40000);
  });
});

const dirs: string[] = [];
let db: Database.Database;
afterEach(async () => {
  vi.useRealTimers();
  if (db?.open) db.close();
  cerrarBaseDatos();
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

/**
 * Chat con un modelo simulado que se comporta como el real (`verificarCifras`): toda cifra comercial tiene que estar
 * escrita. `conAlta: false` es un servicio sin alta de productos.
 */
async function preparar({ conAlta = true } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'neltume-producto-chat-'));
  dirs.push(dir);
  const ruta = join(dir, 'cotizador.sqlite');
  db = abrirBaseDatos(ruta, { cachear: false });
  guardarCatalogo(db, catalogo());
  const repo = new RepositorioCatalogoSqlite(db);
  const interpretar = vi.fn();
  const llm: LLM = { interpretar, verificarCifras: true, anclaje: 'avisar' };
  const almacen = new Almacen(dir, ruta);
  const servicio = new Servicio(
    repo,
    llm,
    almacen,
    { nombre: 'Paula', email: 'paula@neltume.cl' },
    undefined,
    conAlta ? altaPorChat(db, repo, 'usuario-1') : undefined,
  );
  const confirmar = (id: string) => new ServicioAltaCatalogo(db, repo, llm).confirmar(id, 'usuario-1', 'Paula');
  const chat = async (mensaje: string, respuesta: unknown, q?: { id: string; actualizada: string }) => {
    interpretar.mockResolvedValueOnce(respuesta);
    return servicio.ejecutar({ tipo: 'chat', mensaje, ...(q ? { id: q.id, actualizada: q.actualizada } : {}) });
  };
  return { repo, almacen, servicio, chat, confirmar };
}

const crear = (input: Record<string, unknown>) => ({
  name: 'crear_producto',
  input: {
    modelo: 'LICAN',
    familia: 'PUERTA',
    madera: 'LENGA',
    tipo: null,
    medida: null,
    anchoMin: 0.8,
    anchoMax: 0.85,
    largo: 2,
    costo: { valor: 18200, iva: 'neto' },
    venta: { valor: 36400, iva: 'neto' },
    margen: null,
    ...input,
  },
});
const PEDIDO =
  'agrega al catálogo la puerta Lican en lenga de 80 a 85 por 2,00, le cuesta 18.200 + iva y el precio de venta es 36.400 + iva';

describe('crear_producto en el chat general', () => {
  it('propone el producto con costo y precio de venta, calcula la ganancia y no lo guarda hasta confirmarlo', async () => {
    const t = await preparar();
    const r = await t.chat(PEDIDO, crear({}));
    expect(r.confirmarProducto).toMatchObject({
      precioVenta: 36400,
      margen: 1,
      fijo: true,
      categoria: 'Puertas sólidas Mara / Lenga',
      margenCategoria: 0.55,
      producto: { modelo: 'LICAN', madera: 'LENGA', precioNeto: 18200, precioVenta: 36400 },
    });
    const texto = r.cotizacion.historial.at(-1)!.texto;
    expect(texto).toContain('Costo de fábrica: $18.200 sin IVA. Precio de venta: $36.400 sin IVA (ganancia de 100 %');
    expect(texto).toContain('¿Lo agrego al catálogo?');
    // Una conversación nueva sin pedido no guarda un borrador vacío.
    expect(r.efimera).toBe(true);
    expect(t.repo.listarManuales()).toEqual([]);

    const guardado = t.confirmar(r.confirmarProducto!.id);
    const leido = t.repo.buscarPorCodigo(guardado.codigo)!;
    expect(leido).toMatchObject({ modelo: 'LICAN', precioNeto: 18200, precioVenta: 36400 });
    expect(precioCatalogo(leido, reglas).precio).toBe(36400);
  });

  it('pasa a neto los montos con IVA y acepta la ganancia en porcentaje', async () => {
    const t = await preparar();
    let r = await t.chat(
      'agrega al catálogo la Lican en lenga de 80 a 85 por 2,00: cuesta $21.658 con IVA y se vende a $43.316 con IVA',
      crear({ costo: { valor: 21658, iva: 'incluido' }, venta: { valor: 43316, iva: 'incluido' } }),
    );
    expect(r.confirmarProducto).toMatchObject({ precioVenta: 36400, producto: { precioNeto: 18200 } });

    r = await t.chat(
      'agrega al catálogo la Lican en lenga de 80 a 85 por 2,00, le cuesta 18.200 + IVA, con 100 % de ganancia',
      crear({ venta: null, margen: 100 }),
    );
    expect(r.confirmarProducto).toMatchObject({ precioVenta: 36400, margen: 1, fijo: true });
  });

  it('sin precio de venta ni ganancia, usa la de la categoría y el producto no queda con precio fijo', async () => {
    const t = await preparar();
    const r = await t.chat(
      'agrega al catálogo la Lican en lenga de 80 a 85 por 2,00, le cuesta 18.200 + IVA',
      crear({ venta: null }),
    );
    expect(r.confirmarProducto).toMatchObject({ precioVenta: 28210, margen: 0.55, fijo: false });
    expect(r.confirmarProducto!.producto.precioVenta).toBeUndefined();
  });

  it('no acepta cifras que la persona no escribió y pregunta lo que falta', async () => {
    const t = await preparar();
    // La IA inventó el precio de venta.
    let r = await t.chat(
      'agrega al catálogo la Lican en lenga de 80 a 85 por 2,00, le cuesta 18.200 + IVA',
      crear({ venta: { valor: 40000, iva: 'neto' } }),
    );
    expect(r.confirmarProducto).toBeUndefined();
    expect(r.cotizacion.historial.at(-1)!.texto).toContain('No encontré escrito el precio de venta');
    // Sin costo.
    r = await t.chat('agrega al catálogo la Lican en lenga', crear({ costo: null, venta: null }));
    expect(r.confirmarProducto).toBeUndefined();
    expect(r.cotizacion.historial.at(-1)!.texto).toContain('¿Cuánto le cobra la fábrica');
    // Falta la madera: lo dice el alta del catálogo.
    r = await t.chat(PEDIDO.replace(' en lenga', ''), crear({ madera: null }));
    expect(r.confirmarProducto).toBeUndefined();
    expect(r.cotizacion.historial.at(-1)!.texto).toContain('la madera');
  });

  it('rechaza un precio de venta fuera del rango de ganancia', async () => {
    const t = await preparar();
    const r = await t.chat(
      'agrega al catálogo la Lican en lenga de 80 a 85 por 2,00, le cuesta 18.200 + IVA y se vende a 8.000 + IVA',
      crear({ venta: { valor: 8000, iva: 'neto' } }),
    );
    expect(r.confirmarProducto).toBeUndefined();
    expect(r.cotizacion.historial.at(-1)!.texto).toContain('el precio de venta debe estar entre');
  });

  it('sin alta de productos, el chat responde que no puede', async () => {
    const t = await preparar({ conAlta: false });
    const r = await t.chat(PEDIDO, crear({}));
    expect(r.confirmarProducto).toBeUndefined();
    expect(r.cotizacion.historial.at(-1)!.texto).toContain('Catálogo → Agregar');
  });

  it('un pendiente de ese modelo se cotiza al precio fijo tras crearlo, y la línea lo conserva', async () => {
    const t = await preparar();
    let r = await t.chat('2 Lican en lenga de 80x200', {
      name: 'modificar_cotizacion',
      input: {
        agregar: [
          {
            modelo: 'LICAN',
            madera: 'LENGA',
            ancho: 0.8,
            alto: 2,
            medida: null,
            cantidad: 2,
            tipoMedida: null,
            fuente: '2 Lican en lenga de 80x200',
          },
        ],
      },
    });
    expect(r.cotizacion.incompletos).toHaveLength(1);
    r = await t.chat(PEDIDO, crear({}), r.cotizacion);
    expect(r.efimera).toBeUndefined();
    t.confirmar(r.confirmarProducto!.id);
    // Lo que hace la pantalla al confirmar: editar sin cambios recalcula.
    const q = (await t.servicio.ejecutar({ tipo: 'editar', id: r.cotizacion.id, actualizada: r.cotizacion.actualizada }))
      .cotizacion;
    expect(q.incompletos).toEqual([]);
    expect(q.montos.lineas[0]).toMatchObject({ precioUnitario: 36400, total: 72800, producto: { precioVenta: 36400 } });
    const releida = t.almacen.obtener(q.id)!;
    expect(releida.montos.lineas[0].producto.precioVenta).toBe(36400);
  });
});
