// Separadores entre los ítems de la cotización: espacios en blanco, títulos y líneas. No son ítems (no cambian
// índices, precios ni notas de pedido); se guardan aparte y siguen a sus ítems al quitar, duplicar, mover o deshacer.
// También los pone el chat (`modificar_cotizacion.separadores`). El modelo se simula.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Catalogo, Producto } from '../src/catalogo/tipos';
import type { Cotizacion } from '../src/negocio/estado';
import {
  filasDetalle,
  moverItemEnDetalle,
  moverSeparador,
  normalizarSeparadores,
  reubicarSeparadores,
  separadoresTrasMover,
  type Separador,
} from '../src/negocio/separadores';
import { Almacen, cerrarAlmacen } from '../src/servidor/almacen';
import { accionSchema } from '../src/servidor/esquema-accion';
import { tablaCotizacion } from '../src/servidor/pdf-cotizacion-tabla';
import { Servicio } from '../src/servidor/servicio';

vi.mock('../src/servidor/pdf', async (original) => ({
  ...(await original<typeof import('../src/servidor/pdf')>()),
  prepararPdf: vi.fn(async () => {}),
  generarPdf: vi.fn(async () => {}),
  plantilla: vi.fn(async () => '<html/>'),
}));

const sep = (id: string, posicion: number, tipo: Separador['tipo'] = 'espacio', texto: string | null = null): Separador => ({
  id,
  tipo,
  posicion,
  texto,
});
/** El detalle como texto: «A» por ítem (con su letra) y el id de cada separador. */
const detalle = (items: { id?: string }[], separadores: Separador[] | undefined) =>
  filasDetalle(items.length, separadores)
    .map((f) => (f.tipo === 'item' ? items[f.indice].id! : `[${f.separador.id}]`))
    .join(' ');
const conIds = (...ids: string[]) => ids.map((id) => ({ id }));

describe('reglas de los separadores', () => {
  it('se intercalan por posición y conservan su orden dentro de una misma posición', () => {
    const items = conIds('A', 'B', 'C');
    expect(detalle(items, [sep('t2', 2), sep('t0', 0), sep('fin', 3), sep('t2b', 2)])).toBe('[t0] A B [t2] [t2b] C [fin]');
    // Una posición fuera de rango queda en el borde; un título vacío pasa a ser un espacio.
    expect(normalizarSeparadores([sep('x', 9), sep('y', -1, 'titulo', '  ')], 3)).toEqual([
      sep('y', 0, 'espacio', null),
      sep('x', 3),
    ]);
  });

  it('un separador sube y baja de a una fila, pasando ítems y otros separadores', () => {
    const items = conIds('A', 'B');
    const inicial = [sep('h', 1), sep('i', 1)];
    expect(detalle(items, moverSeparador(inicial, 'h', 'arriba', 2))).toBe('[h] A [i] B');
    expect(detalle(items, moverSeparador(inicial, 'h', 'abajo', 2))).toBe('A [i] [h] B');
    expect(detalle(items, moverSeparador(inicial, 'i', 'abajo', 2))).toBe('A [h] B [i]');
    // En el borde no cambia.
    expect(detalle(items, moverSeparador([sep('h', 0)], 'h', 'arriba', 2))).toBe('[h] A B');
  });

  it('subir el primer ítem bajo un título lo deja sobre el título, sin reordenar los ítems', () => {
    const items = conIds('A', 'B', 'C');
    const titulo = [sep('h', 2, 'titulo', 'Marcos')];
    const subir = moverItemEnDetalle(titulo, 2, 'arriba', 3);
    expect(subir.reordenar).toBeNull();
    expect(detalle(items, subir.separadores)).toBe('A B C [h]');
    // Sin separador al lado, es un reordenar normal.
    expect(moverItemEnDetalle(titulo, 1, 'arriba', 3).reordenar).toEqual({ desde: 1, hasta: 0 });
  });

  it('al reordenar ítems, los demás siguen bajo su título', () => {
    // [A, B, H, C, D]: A va al lugar de C (queda bajo H, junto a C); D sube al inicio (B sigue sobre H).
    const h = [sep('H', 2)];
    expect(detalle(conIds('B', 'C', 'A', 'D'), separadoresTrasMover(h, 0, 2, 4))).toBe('B [H] C A D');
    expect(detalle(conIds('D', 'A', 'B', 'C'), separadoresTrasMover(h, 3, 0, 4))).toBe('D A B [H] C');
  });

  it('al quitar, duplicar o agregar ítems, cada separador sigue sobre el ítem que tenía debajo', () => {
    const antes = conIds('A', 'B', 'C');
    const h = [sep('H', 1, 'titulo', 'Puertas'), sep('fin', 3)];
    // Se quita B (el de debajo de H): H queda sobre el siguiente, C.
    expect(detalle(conIds('A', 'C'), reubicarSeparadores(h, antes, conIds('A', 'C')))).toBe('A [H] C [fin]');
    // Se duplica A: la copia queda bajo A y sobre H.
    expect(detalle(conIds('A', 'A2', 'B', 'C'), reubicarSeparadores(h, antes, conIds('A', 'A2', 'B', 'C')))).toBe(
      'A A2 [H] B C [fin]',
    );
    // Se agrega D al final: queda bajo el separador que estaba al final (un título espera sus productos).
    expect(detalle(conIds('A', 'B', 'C', 'D'), reubicarSeparadores(h, antes, conIds('A', 'B', 'C', 'D')))).toBe(
      'A [H] B C [fin] D',
    );
  });
});

describe('tabla de la cotización con separadores', () => {
  it('imprime el título, el espacio y la línea a todo el ancho, sin importes', () => {
    const fila = { producto: '<b>Molco</b>', cantidad: 1, unitario: '$1', total: '$1' };
    const html = tablaCotizacion([{ separador: 'titulo', titulo: 'Puertas &amp; marcos' }, fila, { separador: 'espacio' }, fila, { separador: 'linea' }], null);
    expect(html).toContain('<tr class="sep sep-titulo"><td colspan="5">Puertas &amp; marcos</td></tr>');
    expect(html).toContain('<tr class="sep sep-espacio"><td colspan="5"></td></tr>');
    expect(html).toContain('<tr class="sep sep-linea"><td colspan="5"></td></tr>');
    expect(html.match(/\+ IVA/g)).toHaveLength(4);
  });

  it('las intercala donde las dejó la persona y las del final van antes del flete', async () => {
    const { conSeparadores } = await import('../src/servidor/pdf');
    const fila = (n: string) => ({ producto: n, cantidad: 1, unitario: '$1', total: '$1' });
    const filas = conSeparadores(
      [
        { indice: 0, fila: fila('A') },
        { indice: 1, fila: fila('B') },
      ],
      { solicitudes: [{}, {}] as never, separadores: [sep('fin', 2, 'linea'), sep('t', 1, 'titulo', '<Marcos>')] },
    );
    expect(filas).toEqual([fila('A'), { separador: 'titulo', titulo: '&lt;Marcos&gt;' }, fila('B'), { separador: 'linea' }]);
  });
});

const puerta = (codigo: string, modelo: string, precioNeto: number): Producto => ({
  codigo,
  modelo,
  familia: 'PUERTA',
  tipo: 'PUERTA PANEL',
  madera: 'LENGA',
  medida: '0.8 A 0.85',
  anchoMin: 0.8,
  anchoMax: 0.85,
  largo: 2,
  precioNeto,
  descripcion: modelo,
  filaOrigen: 1,
});
const catalogo: Catalogo = {
  fuente: 'test',
  sha256: 'test',
  fecha: '2026-01-01',
  productos: [puerta('MOL-L-3-B', 'MOLCO', 90_000), puerta('RAN-L-3-B', 'RANCO', 100_000), puerta('LIC-L-3-B', 'LICAN', 110_000)],
};

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    cerrarAlmacen(join(dir, 'cotizador.sqlite'));
    await rm(dir, { recursive: true, force: true });
  }
});

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'neltume-separadores-'));
  dirs.push(dir);
  const almacen = new Almacen(dir);
  const llm = { interpretar: vi.fn(), verificarCifras: true, anclaje: 'avisar' as const };
  const servicio = new Servicio(catalogo, llm as never, almacen);
  let q: Cotizacion | undefined;
  const ir = async (accion: Record<string, unknown>) => {
    // Como la ruta: lo que no pasa el esquema de la API no llega al servicio.
    const datos = { ...accion, ...(q ? { id: q.id, ...(accion.tipo === 'duplicar' ? {} : { actualizada: q.actualizada }) } : {}) };
    if (q) expect(accionSchema.safeParse(datos).success, JSON.stringify(datos)).toBe(true);
    const r = await servicio.ejecutar(datos as never);
    q = r.cotizacion;
    return r;
  };
  const chat = async (mensaje: string, input: object) => {
    llm.interpretar.mockResolvedValueOnce({ name: 'modificar_cotizacion', input });
    return ir({ tipo: 'chat', mensaje });
  };
  const nombres = () => q!.solicitudes.map((s) => s.modelo);
  /** El detalle por modelo: «MOLCO [Puertas] RANCO». */
  const vista = () =>
    filasDetalle(q!.solicitudes.length, q!.separadores)
      .map((f) =>
        f.tipo === 'item'
          ? q!.solicitudes[f.indice].modelo
          : `[${f.separador.tipo === 'titulo' ? f.separador.texto : f.separador.tipo}]`,
      )
      .join(' ');
  return { ir, chat, almacen, actual: () => q!, nombres, vista, llm };
}

async function tresPuertas(t: Awaited<ReturnType<typeof setup>>) {
  for (const codigo of ['MOL-L-3-B', 'RAN-L-3-B', 'LIC-L-3-B'])
    await t.ir({ tipo: 'agregar_producto', codigo, cantidad: 1, ancho: 0.8, alto: 2, tipoMedida: 'hoja' });
}

describe('separadores en la cotización', () => {
  it('se guardan sin tocar ítems ni montos, y siguen a sus ítems al quitar, duplicar, mover y deshacer', async () => {
    const t = await setup();
    await tresPuertas(t);
    const montos = structuredClone(t.actual().montos);
    const { cotizacion: q } = await t.ir({
      tipo: 'separadores',
      separadores: [
        { id: 's1', tipo: 'titulo', posicion: 0, texto: '  Puertas   principales ' },
        { id: 's2', tipo: 'linea', posicion: 2 },
        { id: 's3', tipo: 'espacio', posicion: 3 },
      ],
    });
    expect(t.vista()).toBe('[Puertas principales] MOLCO RANCO [linea] LICAN [espacio]');
    expect(q.montos.neto).toBe(montos.neto);
    expect(q.solicitudes).toHaveLength(3);
    // Se leen de la base igual que se guardaron.
    expect(t.almacen.obtener(q.id)?.separadores).toEqual(t.actual().separadores);

    await t.ir({ tipo: 'duplicar_item', indice: 1 });
    expect(t.vista()).toBe('[Puertas principales] MOLCO RANCO RANCO [linea] LICAN [espacio]');
    await t.ir({ tipo: 'quitar', indice: 0 });
    expect(t.vista()).toBe('[Puertas principales] RANCO RANCO [linea] LICAN [espacio]');
    // Lican sube al lugar de la primera Ranco: queda en el tramo de arriba, la otra Ranco sigue sobre la línea.
    await t.ir({ tipo: 'reordenar', desde: 2, hasta: 0 });
    expect(t.vista()).toBe('[Puertas principales] LICAN RANCO RANCO [linea] [espacio]');

    // Deshacer en la web manda los ítems y los separadores de la instantánea.
    const ahora = t.actual();
    await t.ir({ tipo: 'restaurar_items', items: ahora.solicitudes, separadores: [{ id: 's9', tipo: 'titulo', posicion: 1, texto: 'Otras' }] });
    expect(t.vista()).toBe('LICAN [Otras] RANCO RANCO');
    // Sin separadores (la app de Android), los que hay siguen a sus ítems.
    await t.ir({ tipo: 'restaurar_items', items: t.actual().solicitudes.slice(1) });
    expect(t.vista()).toBe('[Otras] RANCO RANCO');
  });

  it('reordenar con los separadores como quedan (arrastre en Android) los aplica en el mismo cambio', async () => {
    const t = await setup();
    await tresPuertas(t);
    await t.ir({ tipo: 'separadores', separadores: [{ id: 'h', tipo: 'titulo', posicion: 1, texto: 'Baños' }] });
    // Molco se arrastra bajo el título, al primer lugar del tramo: Ranco [Baños] Molco Lican.
    await t.ir({ tipo: 'reordenar', desde: 0, hasta: 1, separadores: [{ id: 'h', tipo: 'titulo', posicion: 1, texto: 'Baños' }] });
    expect(t.vista()).toBe('RANCO [Baños] MOLCO LICAN');
    // Solo los separadores, sin mover ítems.
    await t.ir({ tipo: 'reordenar', desde: 0, hasta: 0, separadores: [{ id: 'h', tipo: 'titulo', posicion: 0, texto: 'Baños' }] });
    expect(t.vista()).toBe('[Baños] RANCO MOLCO LICAN');
  });

  it('agregar un producto lo deja bajo el título que estaba al final', async () => {
    const t = await setup();
    await t.ir({ tipo: 'agregar_producto', codigo: 'MOL-L-3-B', cantidad: 1, ancho: 0.8, alto: 2, tipoMedida: 'hoja' });
    await t.ir({ tipo: 'separadores', separadores: [{ id: 'm', tipo: 'titulo', posicion: 1, texto: 'Marcos' }] });
    await t.ir({ tipo: 'agregar_producto', codigo: 'RAN-L-3-B', cantidad: 1, ancho: 0.8, alto: 2, tipoMedida: 'hoja' });
    expect(t.vista()).toBe('MOLCO [Marcos] RANCO');
  });

  it('la actividad registra el cambio y una copia de la cotización conserva los separadores', async () => {
    const t = await setup();
    await tresPuertas(t);
    const { cotizacion: q } = await t.ir({ tipo: 'separadores', separadores: [{ id: 'x', tipo: 'titulo', posicion: 1, texto: 'Baño' }] });
    const eventos = t.almacen.eventos(q.id).map((e) => e.detalle);
    expect(eventos).toContain('Separador agregado: Título «Baño»');
    const { cotizacion: copia } = await t.ir({ tipo: 'duplicar' });
    expect(copia.id).not.toBe(q.id);
    expect(copia.separadores).toEqual(q.separadores);
  });

  it('rechaza dos separadores con la misma identidad', async () => {
    const t = await setup();
    await tresPuertas(t);
    await expect(
      t.ir({ tipo: 'separadores', separadores: [{ id: 'a', tipo: 'espacio', posicion: 0 }, { id: 'a', tipo: 'linea', posicion: 1 }] }),
    ).rejects.toThrow(/misma identidad/);
  });
});

describe('separadores por chat', () => {
  it('pone un título sobre un ítem nuevo y otro sobre uno que ya estaba, en el mismo turno', async () => {
    const t = await setup();
    const pedido = '1 Molco lenga de 80x200';
    await t.chat(pedido, { agregar: [{ modelo: 'MOLCO', madera: 'LENGA', ancho: 0.8, alto: 2, medida: null, cantidad: 1, tipoMedida: 'hoja', fuente: pedido }] });
    const msg = 'agrega 1 Ranco lenga de 80x200 con el título Baños, y un título Dormitorios sobre la Molco';
    const r = await t.chat(msg, {
      agregar: [{ modelo: 'RANCO', madera: 'LENGA', ancho: 0.8, alto: 2, medida: null, cantidad: 1, tipoMedida: 'hoja', fuente: '1 Ranco lenga de 80x200' }],
      separadores: {
        agregar: [
          { tipo: 'titulo', texto: 'Baños', antesDeItem: null, antesDeNuevo: 0 },
          { tipo: 'titulo', texto: 'Dormitorios', antesDeItem: 0, antesDeNuevo: null },
        ],
      },
    });
    expect(t.vista()).toBe('[Dormitorios] MOLCO [Baños] RANCO');
    expect(r.cotizacion.historial.at(-1)?.texto).toMatch(/ordené el detalle/);
  });

  it('solo separadores: agrega una línea al final, cambia un título y quita otro; la IA los ve en borrador', async () => {
    const t = await setup();
    await tresPuertas(t);
    await t.ir({
      tipo: 'separadores',
      separadores: [
        { id: 'a', tipo: 'titulo', posicion: 0, texto: 'Puertas' },
        { id: 'b', tipo: 'titulo', posicion: 2, texto: 'Sobra' },
      ],
    });
    await t.chat('cambia el título Puertas por Interiores, quita el título Sobra y pon una línea al final', {
      separadores: {
        cambiar: [{ indice: 0, texto: 'Interiores' }],
        quitar: [1],
        agregar: [{ tipo: 'linea', texto: null, antesDeItem: null, antesDeNuevo: null }],
      },
    });
    expect(t.vista()).toBe('[Interiores] MOLCO RANCO LICAN [linea]');
    expect(t.nombres()).toEqual(['MOLCO', 'RANCO', 'LICAN']);
    // En el turno siguiente la IA recibe los separadores con el ítem que tienen debajo.
    await t.chat('quita la línea', { separadores: { quitar: [1] } });
    const contexto = t.llm.interpretar.mock.calls.at(-1)![0];
    expect(contexto.borrador.separadores).toEqual([
      { indice: 0, tipo: 'titulo', texto: 'Interiores', antesDeItem: 0 },
      { indice: 1, tipo: 'linea', texto: null, antesDeItem: null },
    ]);
    expect(t.vista()).toBe('[Interiores] MOLCO RANCO LICAN');
  });

  it('un espacio o una línea nueva va sobre el título que ya encabeza esos productos; un título, junto a ellos', async () => {
    const t = await setup();
    await tresPuertas(t);
    await t.ir({ tipo: 'separadores', separadores: [{ id: 'm', tipo: 'titulo', posicion: 2, texto: 'Marcos' }] });
    await t.chat('deja un espacio entre las puertas y los marcos', {
      separadores: { agregar: [{ tipo: 'espacio', texto: null, antesDeItem: 2, antesDeNuevo: null }] },
    });
    expect(t.vista()).toBe('MOLCO RANCO [espacio] [Marcos] LICAN');
    await t.chat('pon el título Lican sobre la Lican', {
      separadores: { agregar: [{ tipo: 'titulo', texto: 'Lican', antesDeItem: 2, antesDeNuevo: null }] },
    });
    expect(t.vista()).toBe('MOLCO RANCO [espacio] [Marcos] [Lican] LICAN');
  });

  it('un título sin texto no se agrega y se avisa', async () => {
    const t = await setup();
    await tresPuertas(t);
    const r = await t.chat('pon un título', { separadores: { agregar: [{ tipo: 'titulo', texto: ' ', antesDeItem: 0, antesDeNuevo: null }] } });
    expect(t.actual().separadores ?? []).toEqual([]);
    expect(r.cotizacion.historial.at(-1)?.texto).toMatch(/qué texto/);
  });
});
