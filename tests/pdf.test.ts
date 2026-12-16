import { afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clienteVacio, type Producto } from '../src/catalogo/tipos';
import { anticipoMinimo, type Cotizacion } from '../src/negocio/estado';
import { cotizar, descripcionLinea, montosVacios, REGLAS, type ReglasComerciales } from '../src/negocio/precios';
import { cerrarBaseDatos } from '../src/servidor/base-datos';
import { Almacen } from '../src/servidor/almacen';
import { Servicio } from '../src/servidor/servicio';
import { productoPersonalizado } from '../src/negocio/personalizados';
import { conReceptor } from './receptor-prueba';

const navegador = vi.hoisted(() => ({
  demora: 0,
  cerrado: 0,
  /** newPage nunca responde, como un Chromium colgado. */
  colgar: false,
  /** Mensaje con que falla la impresión. */
  falla: null as string | null,
  /** Se espera antes de abrir cada página. */
  alAbrir: null as (() => Promise<void>) | null,
  /** El lanzamiento de Chromium no termina hasta que esto se cumpla. */
  lanzamiento: null as Promise<void> | null,
  /** `footerTemplate` de la última impresión. */
  pie: '',
}));
vi.mock('playwright', () => ({
  chromium: {
    launch: vi.fn(async () => {
      await navegador.lanzamiento;
      return {
        on: () => {},
        newPage: async () => {
          await navegador.alAbrir?.();
          if (navegador.colgar) await new Promise(() => {});
          return {
            close: async () => {},
            setDefaultTimeout: () => {},
            route: async () => {},
            setContent: async () => {},
            evaluate: async () => {},
            pdf: async ({ path, footerTemplate }: { path: string; footerTemplate?: string }) => {
              navegador.pie = footerTemplate ?? '';
              await new Promise((r) => setTimeout(r, navegador.demora));
              if (navegador.falla) throw new Error(navegador.falla);
              const { writeFile: escribir } = await import('node:fs/promises');
              await escribir(path, '%PDF-1.4');
            },
          };
        },
        close: async () => {
          navegador.cerrado++;
        },
      };
    }),
  },
}));
const { cerrarNavegadorPdf, descripcionImpresa, descripcionLegible, generarPdf, inyectarRecursos, medidaPedida, plantilla, plantillaPruebaConexion, prepararPdf } =
  await import('../src/servidor/pdf');

const puerta: Producto = {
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
};
const cotizacion = (): Cotizacion => ({
  id: 'x',
  numero: 325,
  estado: 'emitida',
  cliente: { ...clienteVacio(), nombre: 'Juan', rut: '12.345.678-5', giro: 'Constructora' },
  solicitudes: [],
  montos: montosVacios(),
  incompletos: [],
  historial: [],
  creada: '2026-09-28T12:00:00.000Z',
  actualizada: '2026-09-28T12:00:00.000Z',
  pdf: null,
  fechaEmision: '2026-09-28T12:00:00.000Z',
  origen: 323,
  vence: '2026-10-12',
  descuento: 10,
  flete: 15000,
  creadaPor: 'Paula',
  emitidaPor: 'Paula',
  aprobadaPor: null,
  anuladaPor: null,
  fechaAnulacion: null,
  motivoAnulacion: null,
  reemplazadaPor: null,
  versionCatalogo: null,
  notas: [],
});
const dirs: string[] = [];
afterEach(async () => {
  Object.assign(navegador, { demora: 0, colgar: false, falla: null, alAbrir: null, lanzamiento: null });
  vi.unstubAllEnvs();
  for (const dir of dirs.splice(0)) {
    cerrarBaseDatos(join(dir, 'cotizador.sqlite'));
    await rm(dir, { recursive: true, force: true });
  }
});

/** Texto visible de la plantilla: sin estilos ni etiquetas, con un salto por cada <br>. */
const textoVisible = (html: string) =>
  html
    .replace(/<style>[\s\S]*?<\/style>/g, '')
    .replace(/<br>/g, '\n')
    .replace(/<[^>]+>/g, ' ');
const veces = (texto: string, parte: string) => texto.split(parte).length - 1;

async function aislarBaseDatos() {
  const dir = await mkdtemp(join(tmpdir(), 'neltume-pdf-db-'));
  dirs.push(dir);
  vi.stubEnv('NELTUME_DB_PATH', join(dir, 'cotizador.sqlite'));
}

describe('Plantillas', () => {
  it('la cotización muestra revisión, vigencia exacta, autor, medidas pedidas, descuento y flete', async () => {
    await aislarBaseDatos();
    const montos = cotizar(
      [{ producto: puerta, cantidad: 2, anchoSolicitado: 0.82, altoSolicitado: 2, tipoMedida: 'vano' }],
      undefined,
      { descuento: 10, flete: 15000 },
    );
    const html = await plantilla(cotizacion(), {
      tipo: 'cotizacion',
      numero: 325,
      montos,
      fecha: '2026-09-28T12:00:00.000Z',
      vence: '2026-10-12',
      autor: 'Paula',
    });
    expect(html).toContain('<dt class="k">Revisión de</dt><dd>N.º 323</dd>');
    // La vigencia va en dd-mm-aaaa; la fecha en palabras es solo la del documento (estándar, sección 7).
    expect(html).toContain('<dt class="k">Válida hasta</dt><dd>12-10-2026</dd>');
    expect(html).toContain('válida hasta el 12-10-2026');
    expect(html).toContain('<dt class="k">Emitida por</dt><dd>Paula</dd>');
    // El ítem se nombra con la medida pedida; el rango del catálogo solo define el precio. El vano no se repite aparte.
    expect(html).toContain('<b>Molco Pino Oregon 0,82 m × 2,00 m</b><span class="cod">MOL-O-3-A</span>');
    // Sin el dibujo del modelo: el producto de catálogo puede ser solo la base del precio de un modelo especial.
    expect(html).not.toMatch(/neltume-dibujo:|<svg|class="dibujo"/);
    expect(html).not.toContain('Medida solicitada');
    expect(html).not.toContain('0,80 a 0,85');
    expect(html).toMatch(/Descuento 10 %.*−\$25\.000/);
    // El flete es una línea del detalle y el subtotal la incluye; el descuento es solo de los productos.
    expect(html).toMatch(/<td class="n">-<\/td><td class="prod"><b>Flete \/ despacho<\/b><span class="cod">FLETE<\/span><\/td><td class="r cant">1<\/td><td class="r unit">\$15\.000<span class="iva">\+ IVA<\/span><\/td><td class="r tot">\$15\.000<span class="iva">\+ IVA<\/span><\/td>/);
    expect(html).toContain('<dt>Subtotal</dt><dd>$265.000</dd>');
    expect(html).toContain('sobre productos');
    expect(html).not.toContain('Flete por despacho</b>');
    // El flete ya está en el detalle: no se pide consultar el valor del despacho.
    expect(html).not.toContain('Consultar valor despacho');
  });

  it('el descuento especial de un ítem muestra precio original, descuento, precio final y el ahorro en el resumen', async () => {
    await aislarBaseDatos();
    const otra = { ...puerta, codigo: 'MOL-R-3-A', madera: 'RAULI', descripcion: 'MOLCO RAULI 0,80 A 0,85 MT X 2 MT' };
    const montos = cotizar(
      [
        { producto: puerta, cantidad: 2, descuento: { tipo: 'porcentaje', valor: 15 } },
        { producto: otra, cantidad: 1 },
      ],
      undefined,
      { descuento: 10 },
    );
    const html = await plantilla(cotizacion(), {
      tipo: 'cotizacion', numero: 325, montos, fecha: '2026-09-28T12:00:00.000Z',
    });
    const [conDescuento, sinDescuento] = html.split('<tr><td class="n">').slice(1).map(textoVisible);
    // Unitario $125.000 → −$18.750 → $106.250; la línea de 2 pasa de $250.000 a $212.500.
    expect(conDescuento).toMatch(/\$125\.000\s+\$106\.250/);
    expect(conDescuento).toMatch(/\$250\.000\s+\$212\.500/);
    expect(conDescuento).toContain('Descuento especial 15 %: −$18.750 c/u · Ahorro $37.500');
    expect(html).toContain('<s class="original">$125.000</s>');
    // La otra línea sigue a su precio, sin tachar ni rótulos de descuento.
    expect(sinDescuento).not.toMatch(/Descuento especial/);
    expect(veces(html, '<s class="original">')).toBe(2);
    const totales = textoVisible(html.split('<dl class="totales">')[1]);
    expect(totales).toMatch(/Subtotal original\s+\$375\.000/);
    expect(totales).toMatch(/Ahorro desc\. especiales\s+−\$37\.500/);
    expect(totales).toMatch(/Subtotal\s+\$337\.500/);
    expect(totales).toMatch(/Descuento 10 %\s+−\$33\.750/);
    // Sin descuentos especiales, el resumen queda como siempre.
    const sin = await plantilla(cotizacion(), {
      tipo: 'cotizacion', numero: 325, montos: cotizar([{ producto: puerta, cantidad: 1 }]), fecha: '2026-09-28T12:00:00.000Z',
    });
    expect(sin).not.toMatch(/Subtotal original|Ahorro|class="original"/);
  });

  it('el PDF mantiene el orden de las líneas que recibió la cotización', async () => {
    await aislarBaseDatos();
    const montos = cotizar([
      { producto: puerta, cantidad: 1, descripcionDocumento: 'Producto C' },
      { producto: puerta, cantidad: 1, descripcionDocumento: 'Producto A' },
      { producto: puerta, cantidad: 1, descripcionDocumento: 'Producto B' },
    ]);
    const html = await plantilla(cotizacion(), {
      tipo: 'cotizacion', numero: 325, montos, fecha: '2026-09-28T12:00:00.000Z',
    });
    const posiciones = ['Producto C', 'Producto A', 'Producto B'].map((nombre) => html.indexOf(nombre));
    expect(posiciones.every((p) => p >= 0)).toBe(true);
    expect(posiciones).toEqual([...posiciones].sort((a, b) => a - b));
  });

  it('el descuento se rotula «por cantidad» solo si lo aplicó un tramo, y el cliente nunca ve márgenes', async () => {
    await aislarBaseDatos();
    const reglas = { ...REGLAS, descuentosPorCantidad: [{ desdePuertas: 10, porcentaje: 5 }] };
    const montos = cotizar([{ producto: puerta, cantidad: 10 }], reglas, { descuento: 5 });
    const pdf = async (q: Partial<Cotizacion>, reglasDocumento: ReglasComerciales = reglas) =>
      textoVisible(
        await plantilla(
          { ...cotizacion(), descuento: 5, reglas: reglasDocumento, ...q },
          {
            tipo: 'cotizacion', numero: 325, montos, fecha: '2026-09-28T12:00:00.000Z', vence: '2026-10-12',
            reglas: reglasDocumento,
          },
        ),
      );
    const automatico = await pdf({ descuentoManual: false });
    expect(automatico).toMatch(/Desc\. por cantidad 5 %\s+−\$/);
    expect(automatico).not.toMatch(/descuento por cantidad/i);
    const manual = await pdf({ descuentoManual: true });
    expect(manual).toMatch(/Descuento 5 %\s+−\$/);
    expect(manual).not.toMatch(/por cantidad/i);
    // Sin tramos en las reglas (cotizaciones anteriores) sigue igual.
    const anterior = await pdf({ descuentoManual: false }, REGLAS);
    expect(anterior).toMatch(/Descuento 5 %\s+−\$/);
    for (const texto of [automatico, manual, anterior]) expect(texto).not.toMatch(/margen/i);
  });

  it('un transportista «Otro» guardado antes no se imprime', async () => {
    await aislarBaseDatos();
    const montos = cotizar([{ producto: puerta, cantidad: 1 }], { ajuste: 0, iva: 0.19 });
    const html = await plantilla(cotizacion(), {
      tipo: 'nota',
      numero: 8,
      montos,
      fecha: '2026-09-28T12:00:00.000Z',
      autor: 'Paulette',
      despacho: { direccion: 'Los Carrera #450', transporte: ' otro ' },
    });
    expect(html).toContain('<dt>Dirección de despacho</dt><dd>Los Carrera #450</dd>');
    expect(html).toContain('<dt>Transporte</dt><dd>Por confirmar</dd>');
    expect(html).not.toMatch(/<dd>\s*otro\s*<\/dd>/i);
  });

  it('la nota imprime giro, despacho, transporte y quién aprobó', async () => {
    await aislarBaseDatos();
    const montos = cotizar([{ producto: puerta, cantidad: 1, anchoSolicitado: 0.83, altoSolicitado: 2, tipoMedida: 'hoja' }], {
      ajuste: 0,
      iva: 0.19,
    });
    const html = await plantilla(cotizacion(), {
      tipo: 'nota',
      numero: 7,
      montos,
      fecha: '2026-09-28T12:00:00.000Z',
      autor: 'Paulette',
      despacho: { direccion: 'Los Carrera #450', transporte: 'Camión' },
    });
    expect(html).toContain('<dt>Giro</dt><dd>Constructora</dd>');
    expect(html).toContain('<dt>Dirección de despacho</dt><dd>Los Carrera #450</dd>');
    expect(html).toContain('<dt>Transporte</dt><dd>Camión</dd>');
    expect(html).toContain('<dt class="k">Aprobada por</dt><dd>Paulette</dd>');
    // La nota no imprime «Medida solicitada» (confundía, dic 2026): el título ya lleva la medida pedida y sigue el código.
    expect(html).toContain('<b>Molco Pino Oregon 0,83 m × 2,00 m</b><span class="cod">MOL-O-3-A</span>');
    expect(textoVisible(html)).not.toContain('Medida solicitada');
    // Sin plano ni cotas: la medida pedida va en el texto.
    expect(html).not.toMatch(/<svg|class="plano|>Plano</);
    // Fábrica ve además el código del producto, solo, para identificarlo aunque importe el PDF a mano.
    expect(html).toContain('<span class="cod">MOL-O-3-A</span>');
    expect(html).not.toContain('Referencia de catálogo');
    expect(textoVisible(html)).not.toMatch(/descuento/i);
    expect(html).toContain('<dt class="k">Cotización</dt><dd>N.º 325</dd>');
    expect(html).toContain('Recibido por fábrica');
    expect(html).not.toContain('GRACIAS');
  });

  it('ninguna fila lleva un número que se lea como cantidad: la nota y la orden marcan cada fila con una raya, y la cotización con un guion', async () => {
    // En la fábrica, los maestros leían el número de fila junto al producto como la cantidad de puertas (nov 2026).
    await aislarBaseDatos();
    const montos = cotizar([{ producto: puerta, cantidad: 3 }, { producto: puerta, cantidad: 1 }], { ajuste: 0, iva: 0.19 });
    const base = { numero: 7, montos, fecha: '2026-09-28T12:00:00.000Z' };
    const tablaDe = (html: string) => html.match(/<table>[\s\S]*?<\/table>/)![0];
    const celdas = (tabla: string, clase: string) =>
      [...tabla.matchAll(new RegExp(`<td class="${clase}">([^<]*)</td>`, 'g'))].map((m) => m[1]);
    for (const doc of [{ ...base, tipo: 'nota' as const }, { ...base, tipo: 'nota' as const, produccion: true }]) {
      const tabla = tablaDe(await plantilla(cotizacion(), doc));
      // La columna queda, sin título, para que las anclas de la fábrica no se muevan.
      expect(tabla).toContain('<th class="n"></th><th class="prod">Producto</th>');
      expect(tabla).not.toContain('N.º');
      expect(celdas(tabla, 'n')).toEqual(['–', '–']);
      // La cantidad sigue solo en «Cant.».
      expect(celdas(tabla, 'r cant')).toEqual(['3', '1']);
    }
    // La cotización al cliente tampoco numera sus filas: la primera columna va sin título y cada fila lleva un guion.
    const cotizacionTabla = tablaDe(await plantilla(cotizacion(), { ...base, tipo: 'cotizacion' }));
    expect(cotizacionTabla).toContain('<th class="n"></th><th class="prod">Producto</th>');
    expect(cotizacionTabla).not.toContain('N.º</th>');
    expect(celdas(cotizacionTabla, 'n')).toEqual(['-', '-']);
  });

  it('el nombre del ítem lleva la medida pedida y el producto (y su precio) sigue siendo el del rango', () => {
    const [l] = cotizar([{ producto: puerta, cantidad: 1, anchoSolicitado: 0.82, altoSolicitado: 2 }]).lineas;
    expect(descripcionLinea(l)).toBe('MOLCO PINO OREGON 0,82 MT X 2,00 MT');
    expect([l.producto.codigo, l.precioUnitario]).toEqual(['MOL-O-3-A', Math.round(100000 * 1.25)]);
    const moldura: Producto = { ...puerta, familia: 'MOLDURA', medida: '2X2', altoMin: 2.4, altoMax: 3.2, largo: 3.2 };
    const [m] = cotizar([{ producto: moldura, cantidad: 1, medidaSolicitada: '2X2', altoSolicitado: 2.75 }]).lineas;
    expect(descripcionLinea(m)).toBe('MOLCO PINO OREGON 2X2 CM X 2,75 MT');
    // Escrita por la persona, manda; sin medidas pedidas (registros antiguos), la del catálogo.
    expect(descripcionLinea({ ...l, descripcionDocumento: 'Puerta principal' })).toBe('Puerta principal');
    expect(descripcionLinea({ ...l, anchoSolicitado: null, altoSolicitado: null })).toBe(puerta.descripcion);
  });

  it('la cotización al cliente muestra la descripción y la medida pedida, sin datos internos ni «No especificado»', async () => {
    await aislarBaseDatos();
    const moldura: Producto = {
      ...puerta,
      codigo: 'MOLD-P-2',
      familia: 'MOLDURA',
      modelo: 'MEDIA CAÑA',
      tipo: null,
      madera: 'PINO',
      medida: '2X2',
      anchoMin: null,
      anchoMax: null,
      largo: 3,
      descripcion: 'MEDIA CAÑA PINO 2X2 CM X 3 MT',
    };
    const montos = cotizar(
      [
        // Sin tipo de medida: la puerta no lleva observación automática.
        { producto: puerta, cantidad: 1, anchoSolicitado: 0.835, altoSolicitado: 2 },
        { producto: puerta, cantidad: 1, anchoSolicitado: 0.835, altoSolicitado: 2, tipoMedida: 'vano', descripcionDocumento: 'Puerta con cerradura', observaciones: 'Abre hacia adentro' },
        { producto: moldura, cantidad: 4 },
      ],
      undefined,
    );
    const html = await plantilla(cotizacion(), { tipo: 'cotizacion', numero: 326, montos, fecha: '2026-09-28T12:00:00.000Z' });
    const texto = textoVisible(html);
    const [sinTipo, , sinMedida] = html.split('<tr><td class="n">').slice(1).map(textoVisible);
    // La cotización no imprime «Medida solicitada» ni hoja o vano, tampoco con una descripción escrita a mano.
    expect(texto).not.toContain('Medida solicitada');
    expect(texto).not.toContain('(Vano)');
    expect(texto).toContain('Puerta con cerradura');
    // Una puerta con nombre escrito a mano no repite la medida aparte: el nombre ya dice la que vale para el cliente.
    expect(texto).not.toContain('Medida: 0,835 × 2,00 m');
    expect(texto).toContain('Observación: Abre hacia adentro');
    // Sin descripción escrita, el nombre es el producto con la medida pedida, no el rango del catálogo.
    expect(veces(texto, 'Molco Pino Oregon 0,835 m × 2,00 m')).toBe(1);
    expect(texto).not.toContain('0,80 a 0,85');
    expect(sinTipo).not.toContain('Medida solicitada');
    expect(sinTipo).not.toContain('edida de');
    expect(sinMedida).not.toContain('Medida solicitada');
    expect(texto).not.toContain('No especificado');
    expect(texto).not.toContain('Tipo de medida');
    expect(texto).not.toContain('Rectificar');
    expect(texto).not.toContain('Referencia de catálogo');
    expect(texto).not.toContain('0,80–0,85');
    // El código solo aparece en su columna, nunca dentro de la descripción.
    expect(veces(texto, 'MOL-O-3-A')).toBe(2);
    expect(veces(texto, 'MOLD-P-2')).toBe(1);
  });

  it('un marco con nombre escrito a mano no repite la medida en pulgadas bajo el nombre', async () => {
    await aislarBaseDatos();
    const marco: Producto = { ...puerta, codigo: 'MAR-L-2X6-B', familia: 'MARCO', modelo: 'MARCO', medida: '2X6', anchoMin: null, anchoMax: null, largo: 2.1, descripcion: 'MARCO LENGA 2X6' };
    const montos = cotizar(
      [{ producto: marco, cantidad: 1, medidaSolicitada: '2X6', altoSolicitado: 2.1, descripcionDocumento: 'Marco Lenga 4,5 CM X 14 CM' }],
      undefined,
    );
    const texto = textoVisible(await plantilla(cotizacion(), { tipo: 'cotizacion', numero: 327, montos, fecha: '2026-09-28T12:00:00.000Z' }));
    expect(texto).toContain('Marco Lenga 4,5 CM X 14 CM');
    expect(texto).not.toContain('Medida:');
    expect(texto).not.toContain('pulg.');
  });

  it('hoja o vano es un dato para fábrica: la cotización y la nota de pedido no lo nombran, la orden de trabajo sí', async () => {
    await aislarBaseDatos();
    const montos = cotizar(
      [
        { producto: puerta, cantidad: 1, anchoSolicitado: 0.82, altoSolicitado: 2, tipoMedida: 'vano' },
        { producto: puerta, cantidad: 1, anchoSolicitado: 0.835, altoSolicitado: 2, tipoMedida: 'vano', descripcionDocumento: 'Puerta con cerradura' },
        { producto: puerta, cantidad: 1, anchoSolicitado: 0.84, altoSolicitado: 2, tipoMedida: 'hoja' },
        { producto: puerta, cantidad: 1, anchoSolicitado: 0.8, altoSolicitado: 2, tipoMedida: 'hoja', descripcionDocumento: 'Puerta de baño' },
      ],
      undefined,
    );
    const fecha = '2026-09-28T12:00:00.000Z';
    const paraCliente = textoVisible(await plantilla(cotizacion(), { tipo: 'cotizacion', numero: 327, montos, fecha }));
    expect(paraCliente).not.toMatch(/vano|hoja/i);
    // La cotización no repite la medida aparte, ni con una descripción escrita a mano: el nombre de catálogo ya la lleva.
    expect(paraCliente).not.toContain('Medida solicitada');
    expect(paraCliente).toContain('Molco Pino Oregon 0,84 m × 2,00 m');
    // La nota de pedido tampoco imprime «Medida solicitada» ni hoja o vano (confundía, dic 2026); el dato se guarda igual.
    const nota = textoVisible(await plantilla(cotizacion(), { tipo: 'nota', numero: 9, montos, fecha }));
    expect(nota).not.toContain('Medida solicitada');
    expect(nota).not.toMatch(/\(vano\)|\(hoja\)|medida de (hoja|vano)/i);
    expect(nota).toContain('Molco Pino Oregon 0,84 m × 2,00 m');
    expect(nota).toContain('Puerta de baño');
    const paraFabrica = textoVisible(await plantilla(cotizacion(), { tipo: 'nota', numero: 9, montos, fecha, produccion: true }));
    expect(paraFabrica).toContain('Medida solicitada: 820 × 2000 mm (Vano)');
    expect(paraFabrica).toContain('Medida solicitada: 835 × 2000 mm (Vano)');
    expect(paraFabrica).toContain('Medida solicitada: 840 × 2000 mm (Hoja)');
    expect(paraFabrica).toContain('Medida solicitada: 800 × 2000 mm (Hoja)');
  });

  it('la orden de trabajo suma el código y la medida exacta; la nota de pedido, solo el código; nunca el margen', async () => {
    await aislarBaseDatos();
    const montos = cotizar(
      [{ producto: puerta, cantidad: 1, anchoSolicitado: 0.835, altoSolicitado: 2, tipoMedida: 'hoja', descripcionDocumento: 'Puerta con cerradura' }],
      { ajuste: 0, iva: 0.19 },
    );
    const doc = { tipo: 'nota' as const, numero: 8, montos, fecha: '2026-09-28T12:00:00.000Z' };
    const nota = textoVisible(await plantilla(cotizacion(), doc));
    expect(nota).toContain('Puerta con cerradura');
    expect(nota).not.toContain('Medida solicitada');
    expect(nota).toContain('MOL-O-3-A');
    const texto = textoVisible(await plantilla(cotizacion(), { ...doc, produccion: true }));
    expect(texto).toContain('Puerta con cerradura');
    expect(texto).toContain('Medida solicitada: 835 × 2000 mm (Hoja)');
    expect(texto).toContain('MOL-O-3-A');
    expect(texto).not.toContain('Referencia de catálogo');
    expect(texto).not.toMatch(/margen|No especificado/i);
  });

  it('la nota de un producto personalizado nombra los PDF del cliente aparte y muestra sus imágenes en las observaciones', async () => {
    const q = cotizacion();
    const { producto } = productoPersonalizado(
      { modelo: 'Puerta japonesa', madera: 'Roble', ancho: 0.8, alto: 2.1, medida: null, cantidad: 1, precioUnitario: 300000 },
      'PUERTA',
    ) as Extract<ReturnType<typeof productoPersonalizado>, { ok: true }>;
    q.solicitudes = [
      {
        modelo: 'Puerta japonesa', madera: 'Roble', ancho: 0.8, alto: 2.1, medida: null, cantidad: 1,
        personalizado: { familia: 'PUERTA' },
        referencias: [
          { archivo: `${'c'.repeat(64)}.pdf`, nombre: 'croquis.pdf', tipo: 'application/pdf', tamano: 10, fecha: '2026-10-06T00:00:00.000Z' },
          { archivo: `${'d'.repeat(64)}.jpg`, nombre: 'foto WhatsApp.jpg', tipo: 'image/jpeg', tamano: 10, fecha: '2026-10-06T00:00:00.000Z' },
        ],
      },
    ];
    const montos = cotizar([{ producto, cantidad: 1, indice: 0, anchoSolicitado: 0.8, altoSolicitado: 2.1 }], { ajuste: 0, iva: 0.19 });
    const html = await plantilla(q, { tipo: 'nota', numero: 9, montos, fecha: '2026-09-28T12:00:00.000Z' });
    const texto = textoVisible(html);
    // La línea de código queda sola: el lector de la fábrica la usa de ancla. Los PDF se nombran en su propia línea.
    expect(html).toContain('<span class="cod">Producto personalizado, fuera de catálogo</span>');
    expect(html).toContain('<span>Referencias del cliente: croquis.pdf</span><span class="cod">');
    expect(texto).not.toContain('Referencia de catálogo');
    // La imagen va en las observaciones de «Para fábrica», con el nombre del ítem (sin número: la nota no numera las
    // filas); el PDF no se incrusta y la foto no se nombra.
    expect(html).toMatch(/<div class="obs"><b>Observaciones<\/b><div>[^<]*<div class="imagenes-item"><p class="k">Puerta japonesa/i);
    expect(html).toContain(`<div><img class="ref" src="neltume-referencia:${'d'.repeat(64)}.jpg" alt=""></div></div></div></div>`);
    expect(html).not.toMatch(/<tr class="imagenes|<tbody><tr[^]*<\/tbody><tbody>/);
    expect(html).not.toContain(`neltume-referencia:${'c'.repeat(64)}`);
    expect(texto).not.toContain('foto WhatsApp');
  });

  it('las imágenes del cliente van en las observaciones de la cotización, la nota y la orden, por ítem', async () => {
    await aislarBaseDatos();
    const q = cotizacion();
    q.observaciones = null;
    const foto = { archivo: `${'e'.repeat(64)}.png`, nombre: 'puerta.png', tipo: 'image/png' as const, tamano: 10, fecha: '2026-10-06T00:00:00.000Z' };
    q.solicitudes = [
      { modelo: 'MOLCO', madera: 'PINO OREGON', ancho: 0.8, alto: 2, medida: null, cantidad: 1 },
      { modelo: 'MOLCO', madera: 'PINO OREGON', ancho: 0.8, alto: 2, medida: null, cantidad: 2, referencias: [foto] },
    ];
    const montos = cotizar([{ producto: puerta, cantidad: 1, indice: 0 }, { producto: puerta, cantidad: 2, indice: 1 }], { ajuste: 0, iva: 0.19 });
    const base = { numero: 9, montos, fecha: '2026-09-28T12:00:00.000Z' };
    const grupo = (rotulo: string) =>
      `<div class="imagenes-item"><p class="k">${rotulo}Molco Pino Oregon 0,80 a 0,85 m × 2 m</p><div><img class="ref" src="neltume-referencia:${foto.archivo}" alt=""></div></div>`;
    // La cotización abre «Observaciones» aunque no tenga texto: solo con las imágenes. El grupo va con el nombre, sin
    // número: la cotización no numera sus filas.
    const cotizacionHtml = await plantilla(q, { ...base, tipo: 'cotizacion' });
    expect(cotizacionHtml).toContain(`<section class="observaciones con-imagenes"><h2>Observaciones</h2>${grupo('')}</section>`);
    expect(cotizacionHtml).not.toContain('Ítem ');
    // La nota y la orden de trabajo no numeran las filas: el grupo va solo con el nombre.
    for (const doc of [{ ...base, tipo: 'nota' as const }, { ...base, tipo: 'nota' as const, produccion: true }]) {
      const html = await plantilla(q, doc);
      expect(html).toContain('<section class="fab con-imagenes">');
      expect(html).toContain(`<div class="obs"><b>Observaciones</b><div>${grupo('')}</div></div>`);
    }
    // La tabla queda solo con texto: un solo grupo de filas y ninguna imagen dentro.
    for (const html of [cotizacionHtml, await plantilla(q, { ...base, tipo: 'nota' })]) {
      const tabla = html.match(/<table>[\s\S]*?<\/table>/)![0];
      expect(tabla.match(/<tbody>/g)).toHaveLength(1);
      expect(tabla).not.toContain('<img');
      expect(html.match(/class="ref"/g)).toHaveLength(1);
    }
    // Sin imágenes ni observaciones, la cotización no abre el bloque.
    q.solicitudes[1].referencias = [];
    expect(await plantilla(q, { ...base, tipo: 'cotizacion' })).not.toContain('class="observaciones');
  });

  it('en la nota, un pedido especial sin costo de fábrica va «Por definir», en su lugar, y no suma', async () => {
    await aislarBaseDatos();
    const q = cotizacion();
    const { producto: especial } = productoPersonalizado(
      { modelo: 'Puerta japonesa', madera: 'Roble', ancho: 1.9, alto: 2.2, medida: null, cantidad: 1, precioUnitario: 450000 },
      'PUERTA',
    ) as Extract<ReturnType<typeof productoPersonalizado>, { ok: true }>;
    q.solicitudes = [
      {
        modelo: 'Puerta japonesa', madera: 'Roble', ancho: 1.9, alto: 2.2, medida: null, cantidad: 1,
        precioUnitario: 450000, personalizado: { familia: 'PUERTA' },
      },
      { modelo: 'MOLCO', madera: 'PINO OREGON', ancho: 0.8, alto: 2, medida: null, cantidad: 2 },
    ];
    q.montos = cotizar([
      { producto: especial, cantidad: 1, indice: 0, anchoSolicitado: 1.9, altoSolicitado: 2.2 },
      { producto: puerta, cantidad: 2, indice: 1 },
    ]);
    // La nota valoriza solo la Molco, a costo de fábrica.
    const montos = cotizar([{ producto: puerta, cantidad: 2, indice: 1 }], { ajuste: 0, iva: 0.19 });
    const html = await plantilla(q, { tipo: 'nota', numero: 9, montos, fecha: '2026-09-28T12:00:00.000Z' });
    const [primera, segunda] = html.split('<tr><td class="n">').slice(1).map(textoVisible);
    expect(primera).toMatch(/Puerta japonesa[\s\S]*Por definir\s+Por definir/i);
    expect(segunda).toContain('Molco');
    const texto = textoVisible(html);
    expect(texto).toContain('Las líneas «Por definir» son pedidos especiales sin costo de fábrica');
    expect(texto).not.toContain('$450.000');
    expect(texto).toMatch(/Total\s+\$238\.000/);
  });

  it('las descripciones en mayúsculas se muestran legibles y las escuadrías llevan unidad', () => {
    expect(descripcionLegible('HUILO HUILO PINO OREGON 0,80 A 0,85 MT X 2,1 MT')).toBe(
      'Huilo Huilo Pino Oregon 0,80 a 0,85 m × 2,1 m',
    );
    expect(descripcionLegible('MARCO PINO OREGON 2X4 PULG KIT')).toBe('Marco Pino Oregon 2x4 pulg. kit');
    expect(descripcionLegible('Puerta especial de raulí')).toBe('Puerta especial de raulí');
    const marco: Producto = { ...puerta, codigo: 'MAR-O-2X4-B', familia: 'MARCO', medida: '2X4', largo: 2.1 };
    const [linea] = cotizar([
      { producto: marco, cantidad: 1, medidaSolicitada: '2X4', altoSolicitado: 2.1 },
    ]).lineas;
    expect(medidaPedida(linea!)).toBe('2x4 pulg. × 2,10 m');
  });

  it('el ancho de un marco o moldura especial viaja en widthMm; sin ancho, null (contrato §4)', async () => {
    const { itemPedido } = await import('../src/servidor/integracion-pedido');
    const { producto: marco } = productoPersonalizado(
      { modelo: 'Marco a medida', madera: 'Pino', ancho: 0.9, alto: 2.1, medida: null, cantidad: 1, precioUnitario: 50000 },
      'MARCO',
    ) as Extract<ReturnType<typeof productoPersonalizado>, { ok: true }>;
    const catalogo: Producto = { ...puerta, codigo: 'MAR-O-2X4-B', familia: 'MARCO', medida: '2X4', largo: 2.1 };
    const [conAncho, sinAncho, deCatalogo] = cotizar([
      { producto: marco, cantidad: 1, anchoSolicitado: 0.9, altoSolicitado: 2.1 },
      { producto: marco, cantidad: 1, altoSolicitado: 2.1 },
      { producto: catalogo, cantidad: 1, medidaSolicitada: '2X4', altoSolicitado: 2.1 },
    ]).lineas;
    const q = cotizacion();
    expect(itemPedido(q, conAncho!, 1).dimensions).toMatchObject({ widthMm: 900, lengthMm: 2100, requested: '0,90 m × 2,10 m' });
    expect(itemPedido(q, sinAncho!, 2).dimensions.widthMm).toBeNull();
    expect(itemPedido(q, deCatalogo!, 3).dimensions.widthMm).toBeNull();
  });

  it('lo escrito a mano en mayúsculas se imprime y se envía tal cual: solo se normaliza lo de la planilla', () => {
    const escrita = 'PUERTA MOLCO MODELO X CON VIDRIO TIPO A';
    const [aMano, deCatalogo] = cotizar([
      { producto: puerta, cantidad: 1, descripcionDocumento: escrita },
      { producto: { ...puerta, descripcion: 'HUILO HUILO PINO OREGON 0,80 A 0,85 MT X 2,1 MT' }, cantidad: 1 },
    ]).lineas;
    expect(descripcionImpresa(aMano!)).toBe(escrita);
    expect(descripcionImpresa({ ...aMano!, descripcionDocumento: null, producto: { ...puerta, codigo: 'OTRO', familia: 'OTRO', descripcion: 'INSTALACIÓN TIPO X' } })).toBe(
      'INSTALACIÓN TIPO X',
    );
    expect(descripcionImpresa(deCatalogo!)).toBe('Huilo Huilo Pino Oregon 0,80 a 0,85 m × 2,1 m');
  });

  it('cada nota nombra a la otra nota de la cotización, y ninguna puerta lleva dibujo ni esquema genérico', async () => {
    await aislarBaseDatos();
    const sinDibujo = { ...puerta, codigo: 'ESP-O-3-A', modelo: 'ESPECIAL', descripcion: 'ESPECIAL PINO OREGON 0,80 A 0,85 MT X 2 MT' };
    const montos = cotizar([{ producto: sinDibujo, cantidad: 2, anchoSolicitado: 0.8, altoSolicitado: 2 }], { ajuste: 0, iva: 0.19 });
    const html = await plantilla(cotizacion(), {
      tipo: 'nota', numero: 577, fabrica: 'panguipulli', montos, fecha: '2026-09-28T12:00:00.000Z',
      otrasNotas: [{ fabrica: 'santiago', numero: 59, items: 1 }],
    });
    expect(textoVisible(html)).toMatch(/La cotización N\.º 325 tiene 2 notas de pedido\. La otra va a Santiago,\s+N\.º 59\s+, con 1 ítem\./);
    expect(html).toContain('<p class="fabrica"><b>Fábrica Panguipulli</b></p>');
    expect(html).toContain('Recibido por fábrica Panguipulli');
    expect(html).not.toMatch(/neltume-dibujo:|class="generico"|<svg/);
  });

  it('la nota de Santiago va a nombre de Neltume.co y sin el aviso de las otras notas; la de Panguipulli no cambia', async () => {
    await aislarBaseDatos();
    const q = cotizacion();
    const antes = structuredClone(q);
    const montos = cotizar([{ producto: puerta, cantidad: 2, anchoSolicitado: 0.83, altoSolicitado: 2, tipoMedida: 'hoja' }], { ajuste: 0, iva: 0.19 });
    const nota = (fabrica: 'panguipulli' | 'santiago', otra: 'panguipulli' | 'santiago') =>
      plantilla(q, {
        tipo: 'nota', numero: fabrica === 'santiago' ? 59 : 577, fabrica, montos, fecha: '2026-09-28T12:00:00.000Z',
        despacho: { direccion: 'Los Carrera #450', transporte: 'Camión' },
        otrasNotas: [{ fabrica: otra, numero: otra === 'santiago' ? 59 : 577, items: 1 }],
      });
    const santiago = await nota('santiago', 'panguipulli');
    const panguipulli = await nota('panguipulli', 'santiago');

    expect(santiago).toContain('<p class="k">Cliente</p><h2>Neltume.co</h2></div>');
    expect(textoVisible(santiago)).not.toContain('Juan');
    expect(santiago).not.toContain('12.345.678-5');
    expect(santiago).not.toContain('Constructora');
    // Sin el recuadro: ni el contenedor ni su texto, y el encabezado sigue directo con las partes.
    expect(santiago).not.toContain('class="otras"');
    expect(textoVisible(santiago)).not.toMatch(/notas de pedido\.|La otra va/);
    expect(santiago).toMatch(/<\/header><section class="partes">/);
    expect(santiago).toContain('<dt>Dirección de despacho</dt><dd>Los Carrera #450</dd>');
    expect(santiago).toContain('<p class="fabrica"><b>Fábrica Santiago</b></p>');
    expect(santiago).toContain('Recibido por fábrica Santiago');

    expect(panguipulli).toContain('<p class="k">Cliente</p><h2>Juan</h2>');
    expect(panguipulli).toContain('<dt>RUT</dt><dd>12.345.678-5</dd>');
    expect(panguipulli).toMatch(/<\/header><p class="otras">La cotización N\.º 325 tiene 2 notas de pedido\. La otra va a Santiago, <b>N\.º 59<\/b>, con 1 ítem\.<\/p><section class="partes">/);

    // Mismas líneas, cantidades, precios y totales en las dos.
    const detalle = (html: string) => html.slice(html.indexOf('<table>'), html.indexOf('<section class="fab">'));
    expect(detalle(santiago)).toBe(detalle(panguipulli));
    // La cotización al cliente sigue con su nombre, y nada del cliente guardado cambió.
    const comercial = await plantilla(q, { tipo: 'cotizacion', numero: 325, montos, fecha: '2026-09-28T12:00:00.000Z' });
    expect(comercial).toContain('<p class="k">Cliente</p><h2>Juan</h2>');
    expect(q).toEqual(antes);
  });

  it('al imprimir, las fuentes y los dibujos de un snapshot anterior se incrustan; una referencia sin archivo queda igual', async () => {
    const html = await inyectarRecursos(
      '<style>@font-face{src:url(neltume-fuente:host-grotesk.woff2)}</style><svg><image href="neltume-dibujo:molco.png"/><image href="neltume-dibujo:no-existe.png"/></svg>',
    );
    expect(html).toMatch(/url\(data:font\/woff2;base64,[A-Za-z0-9+/=]{1000,}\)/);
    expect(html).toMatch(/href="data:image\/png;base64,[A-Za-z0-9+/=]{1000,}"/);
    expect(html).toContain('href="neltume-dibujo:no-existe.png"');
  });

  it('las condiciones comerciales configuradas se imprimen y la aceptación se omite si está anulada', async () => {
    await aislarBaseDatos();
    vi.stubEnv('NELTUME_CONDICIONES_PAGO', '50 % anticipo');
    const montos = cotizar([{ producto: puerta, cantidad: 1 }]);
    const doc = { tipo: 'cotizacion' as const, numero: 330, montos, fecha: '2026-09-28T12:00:00.000Z' };
    const html = await plantilla(cotizacion(), doc);
    expect(html).toContain('<p>50 % anticipo</p>');
    // Sin flete, el despacho se consulta aparte.
    expect(html).toContain('Consultar valor despacho.');
    expect(html).not.toContain('Plazo de entrega');
    expect(html).toContain('Para aceptar esta cotización');
    const anulada = await plantilla(cotizacion(), {
      ...doc,
      anulada: { fecha: null, motivo: null, por: null },
    });
    expect(anulada).not.toContain('Para aceptar esta cotización');
    expect(anulada).toContain('COTIZACIÓN ANULADA');
    vi.unstubAllEnvs();
  });
});

describe('Estilo de los documentos (docs/estilo-documentos-v1.md)', () => {
  const nota = { tipo: 'nota' as const, numero: 577, fabrica: 'panguipulli' as const, fecha: '2026-10-25T12:00:00.000Z' };
  const unaPuerta = () => cotizar([{ producto: puerta, cantidad: 2, anchoSolicitado: 0.82, altoSolicitado: 2, tipoMedida: 'hoja' }]);

  it('cada documento lleva la marca de versión del estilo y solo las tipografías y colores del estándar', async () => {
    await aislarBaseDatos();
    const documentos = [
      await plantilla(cotizacion(), { tipo: 'cotizacion', numero: 325, montos: unaPuerta(), fecha: '2026-10-25T12:00:00.000Z' }),
      await plantilla(cotizacion(), { ...nota, montos: unaPuerta() }),
      await plantilla(cotizacion(), { ...nota, montos: unaPuerta(), produccion: true }),
      await plantillaPruebaConexion({ eventId: '3f9a12bc-0000-4000-8000-000000000000', fecha: new Date('2026-10-25T18:00:00Z'), emisor: 'Tienda', destino: 'Fábrica' }),
    ];
    for (const html of documentos) {
      expect(html).toContain('<meta name="neltume-estilo" content="1">');
      const css = html.match(/<style>([\s\S]*?)<\/style>/)![1];
      expect(css).not.toMatch(/Newsreader|Host Grotesk/);
      for (const archivo of ['fraunces-latin-500-normal.woff', 'instrument-sans-latin-400-normal.woff', 'instrument-sans-latin-600-normal.woff', 'jetbrains-mono-latin-400-normal.woff'])
        expect(css).toContain(`neltume-fuente:${archivo}`);
      // Sin ligaduras (también donde el atajo `font:` las restablece) y sin interletrado: pdfjs parte el texto por letras.
      expect(css).toContain('*{font-variant-ligatures:none!important}');
      expect(css).not.toContain('letter-spacing');
      // Cada aplicación conserva sus colores: la tienda, los de la clave `tienda` del archivo de tokens (el terracota,
      // que es el acento de la fábrica, no aparece).
      const paleta = JSON.parse(await readFile(join(process.cwd(), 'docs/estilo-documentos-tokens.json'), 'utf8')).colores.tienda;
      const variable = (nombre: string) => css.match(new RegExp(`--${nombre}:(#[0-9a-f]{6})`))?.[1];
      expect({
        tinta: variable('ink'),
        gris: variable('muted'),
        filete: variable('line'),
        fondoSuave: variable('soft'),
        acento: variable('green'),
        calido: variable('calido'),
        total: variable('total'),
        anulada: variable('anulada'),
      }).toEqual(paleta);
      expect(css).not.toMatch(/#9a4524|154,69,36/);
    }
  });

  it('las imágenes del cliente y la celda de producto coinciden con los tokens del estándar', async () => {
    await aislarBaseDatos();
    const { imagenesReferencia: imagenes, roles, plano } = JSON.parse(await readFile(join(process.cwd(), 'docs/estilo-documentos-tokens.json'), 'utf8'));
    expect(plano).toBeUndefined();
    const html = await plantilla(cotizacion(), { ...nota, montos: unaPuerta() });
    const css = html.match(/<style>([\s\S]*?)<\/style>/)![1];
    expect(css).not.toMatch(/\.plano|\.dibujo|\.generico/);
    expect(css).toContain(`.imagenes-item>div{display:flex;flex-wrap:wrap;gap:${imagenes.separacionMm}mm;`);
    expect(css).toContain(`.ref{display:block;max-width:${imagenes.anchoMaxMm}mm;max-height:${imagenes.altoMaxMm}mm;`);
    // La reducción al imprimir: lado mayor y calidad del JPEG.
    const fuente = await readFile(join(process.cwd(), 'src/servidor/pdf.ts'), 'utf8');
    expect(fuente).toContain(`const LADO_IMAGEN_PX = ${imagenes.ladoMaxPx};`);
    expect(fuente).toContain(`let calidad = ${imagenes.calidadJpeg};`);
    expect(fuente).toContain(`lienzo.toDataURL('${imagenes.formato}', calidad)`);
    // El presupuesto del documento y sus pisos: calidad mínima y lado menor.
    expect(imagenes.presupuestoBytes).toBe(4 * 1024 * 1024);
    expect(fuente).toContain('const PRESUPUESTO_IMAGENES_BYTES = 4 * 1024 * 1024;');
    expect(fuente).toContain(`if (calidad > ${imagenes.calidadJpegMin})`);
    expect(fuente).toContain(`medida = Math.max(${imagenes.ladoMinPx},`);
    // La celda de producto: título, medida, detalle, referencia y la etiqueta de la firma.
    expect(css).toContain(`.prod b{display:block;font-size:${roles.productoTitulo.tamanoPt}pt}`);
    expect(css).toContain(`.prod span{display:block;color:var(--muted);font-size:${roles.productoDetalle.tamanoPt}pt;`);
    expect(css).toContain(`.prod .medida{color:var(--ink);font-weight:${roles.productoMedida.peso}}`);
    expect(css).toContain(`.prod .cod{font-size:${roles.productoReferencia.tamanoPt}pt;`);
    expect(css).toContain(`font-size:${roles.firma.tamanoPt}pt;color:var(--muted)}`);
  });

  it('los textos del cuerpo usan el rol «texto» y el título de «N.º» el del encabezado de tabla (tokens del estándar)', async () => {
    await aislarBaseDatos();
    const { roles } = JSON.parse(await readFile(join(process.cwd(), 'docs/estilo-documentos-tokens.json'), 'utf8'));
    const t = roles.texto.tamanoPt;
    const css = (await plantilla(cotizacion(), { ...nota, montos: unaPuerta() })).match(/<style>([\s\S]*?)<\/style>/)![1];
    expect(css).toContain(`.datos{display:grid;grid-template-columns:auto 1fr;gap:.9mm 4mm;margin-top:2.6mm;font-size:${t}pt}`);
    expect(css).toContain(`padding:.9mm 0;font-size:${t}pt}.totales dt`);
    expect(css).toContain(`.linea{display:flex;gap:3mm;align-items:baseline;margin-top:3mm;font-size:${t}pt}`);
    expect(css).toContain(`.obs{margin-top:3mm;font-size:${t}pt}`);
    expect(css).toContain(`.observaciones p{font-size:${t}pt;`);
    const cssPrueba = (await plantillaPruebaConexion({ eventId: '3f9a12bc-0000-4000-8000-000000000000', fecha: new Date('2026-10-25T18:00:00Z'), emisor: 'Tienda', destino: 'Fábrica' })).match(/<style>([\s\S]*?)<\/style>/)![1];
    expect(cssPrueba).toContain(`.prueba-nota{margin-top:6mm;font-size:${t}pt;`);
    // El título de la columna «N.º» no hereda el tamaño de los números de fila: es un encabezado de tabla.
    expect(css).toContain(`th{font-weight:600;font-size:${roles.encabezadoTabla.tamanoPt}pt;`);
    expect(css).toContain('.n{width:6mm;color:var(--muted)}');
    expect(css).toContain(`td.n{font-size:${t}pt}`);
  });

  it('el pie de la prueba de conexión lleva los datos de la empresa, como el de los demás documentos', async () => {
    await aislarBaseDatos();
    const pieDe = (html: string) => html.match(/<meta name="neltume-pie" content="([^"]*)">/)![1];
    const prueba = await plantillaPruebaConexion({ eventId: '3f9a12bc-0000-4000-8000-000000000000', fecha: new Date('2026-10-25T18:00:00Z'), emisor: 'Tienda', destino: 'Fábrica' });
    const cot = await plantilla(cotizacion(), { tipo: 'cotizacion', numero: 325, montos: unaPuerta(), fecha: '2026-10-25T12:00:00.000Z' });
    expect(pieDe(prueba)).not.toBe('');
    expect(pieDe(prueba)).toBe(pieDe(cot));
    expect(prueba).not.toContain('sin valor comercial · código');
  });

  it('el código va en mono en la cotización, donde es un campo propio; en la nota, en gris en la fuente del texto', async () => {
    await aislarBaseDatos();
    const css = (await plantilla(cotizacion(), { tipo: 'cotizacion', numero: 325, montos: unaPuerta(), fecha: '2026-10-25T12:00:00.000Z' })).match(/<style>([\s\S]*?)<\/style>/)![1];
    expect(css).toMatch(/\.cotizacion \.prod \.cod\{font-family:'JetBrains Mono'/);
    expect(css).not.toMatch(/\.nota [^{]*\.cod\{[^}]*JetBrains/);
  });

  it('el pie de un documento del estándar va a 7,5 pt en Instrument Sans; el de un snapshot anterior se imprime como se emitió', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'neltume-pdf-pie-'));
    dirs.push(dir);
    await generarPdf(dir, 'nuevo.pdf', '<html><head><meta name="neltume-estilo" content="1"><meta name="neltume-pie" content="Neltume.co · RUT 1"></head></html>');
    expect(navegador.pie).toContain("font:7.5pt 'Instrument Sans'");
    // Si los datos de Neltume no caben en una línea, «Página n de m» queda en la última.
    expect(navegador.pie).toContain('align-items:flex-end');
    expect(navegador.pie).toMatch(/@font-face\{font-family:'Instrument Sans';src:url\(data:font\/woff;base64,[A-Za-z0-9+/=]{1000,}\) format\('woff'\)\}/);
    expect(navegador.pie).toContain('Neltume.co · RUT 1');
    expect(navegador.pie).toContain('<span class="pageNumber"></span> de <span class="totalPages"></span>');
    // Un snapshot sin la marca (emitido antes del estándar) se reimprime con el pie de entonces.
    await generarPdf(dir, 'anterior.pdf', '<html><head><meta name="neltume-pie" content="Neltume.co"></head></html>');
    expect(navegador.pie).toContain('font:7px Helvetica');
    expect(navegador.pie).not.toContain('@font-face');
  });

  it('las fuentes anteriores siguen en pdf-recursos: los documentos ya emitidos se reimprimen con ellas', async () => {
    const html = await inyectarRecursos(
      '<style>@font-face{src:url(neltume-fuente:newsreader.woff2)}@font-face{src:url(neltume-fuente:host-grotesk.woff2)}@font-face{src:url(neltume-fuente:fraunces-latin-500-normal.woff)}</style>',
    );
    expect(html).not.toContain('neltume-fuente:');
    expect(veces(html, 'url(data:font/woff2;base64,')).toBe(2);
    expect(veces(html, 'url(data:font/woff;base64,')).toBe(1);
  });

  it('la orden de trabajo va solo con la obra y el despacho, sin los datos del cliente ni el personal', async () => {
    await aislarBaseDatos();
    const q = { ...cotizacion(), cliente: { ...clienteVacio(), nombre: 'Ana Soto', rut: '12.345.678-5', telefono: '+56 9 1234 5678', proyecto: 'Edificio Los Robles' } };
    const doc = { ...nota, montos: unaPuerta(), autor: 'Paula', despacho: { direccion: 'Camino a Niebla km 3', transporte: 'Starken', entregaComprometida: '15-11-2026' } };
    const orden = await plantilla(q, { ...doc, produccion: true });
    expect(orden).toContain('class="partes una"');
    expect(textoVisible(orden)).toContain('Edificio Los Robles');
    expect(textoVisible(orden)).toContain('Camino a Niebla km 3');
    expect(textoVisible(orden)).not.toMatch(/Ana Soto|12\.345\.678-5|1234 5678|Paula|Aprobada por|Emitida por/);
    // La nota comercial, en cambio, conserva al cliente y quién aprobó.
    const comercial = textoVisible(await plantilla(q, doc));
    expect(comercial).toMatch(/Ana Soto/);
    expect(comercial).toMatch(/Aprobada por\s+Paula\s+Emitida por/);
  });
});

describe('generarPdf', () => {
  it('escribe con permisos privados y nunca sobrescribe un documento', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'neltume-pdf-'));
    dirs.push(dir);
    await generarPdf(dir, 'cotizacion-1.pdf', '<html/>');
    expect((await stat(join(dir, 'pdf'))).mode & 0o777).toBe(0o700);
    expect((await stat(join(dir, 'pdf', 'cotizacion-1.pdf'))).mode & 0o777).toBe(0o600);
    await writeFile(join(dir, 'pdf', 'cotizacion-2.pdf'), 'original');
    await expect(generarPdf(dir, 'cotizacion-2.pdf', '<html/>')).rejects.toMatchObject({
      codigo: 'pdf_no_disponible',
    });
    expect((await readdir(join(dir, 'pdf'))).sort()).toEqual(['cotizacion-1.pdf', 'cotizacion-2.pdf']);
  });

  it('corta la generación al vencer el plazo total y cierra el navegador', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'neltume-pdf-'));
    dirs.push(dir);
    navegador.demora = 500;
    const cerrados = navegador.cerrado;
    await expect(generarPdf(dir, 'cotizacion-3.pdf', '<html/>', 50)).rejects.toMatchObject({
      codigo: 'pdf_no_disponible',
      tecnico: expect.stringContaining('50 ms'),
    });
    expect(navegador.cerrado).toBe(cerrados + 1);
    await new Promise((r) => setTimeout(r, 600));
    expect(await readdir(join(dir, 'pdf'))).toEqual([]);
  });
});

describe('prepararPdf', () => {
  it('corta la apertura de página de un Chromium colgado al vencer el plazo y lo descarta', async () => {
    navegador.colgar = true;
    const cerrados = navegador.cerrado;
    await expect(prepararPdf(50)).rejects.toMatchObject({
      codigo: 'pdf_no_disponible',
      status: 503,
      tecnico: expect.stringContaining('50 ms'),
    });
    expect(navegador.cerrado).toBe(cerrados + 1);
  });

  it('el arranque del Chromium compartido no hereda el plazo corto de quien lo pidió primero', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'neltume-pdf-'));
    dirs.push(dir);
    const { chromium } = await import('playwright');
    const lanzar = vi.mocked(chromium.launch);
    // Un documento que vence casi al instante (o el healthcheck) puede ser el primero en pedir el navegador: si el
    // arranque llevara su plazo, fallaría también para los demás documentos que lo esperan.
    for (const pedir of [() => prepararPdf(50), () => generarPdf(dir, 'cotizacion-6.pdf', '<html/>', 50)]) {
      await cerrarNavegadorPdf();
      lanzar.mockClear();
      await pedir().catch(() => {});
      expect(lanzar).toHaveBeenCalledTimes(1);
      expect(lanzar.mock.calls[0]![0]!.timeout).toBeGreaterThan(1_000);
    }
  });

  it('un documento de plazo corto no espera a un arranque lento ni lo descarta: el siguiente lo aprovecha', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'neltume-pdf-'));
    dirs.push(dir);
    const { chromium } = await import('playwright');
    const lanzar = vi.mocked(chromium.launch);
    await cerrarNavegadorPdf();
    lanzar.mockClear();
    let terminarArranque!: () => void;
    navegador.lanzamiento = new Promise<void>((r) => (terminarArranque = r));
    const cerrados = navegador.cerrado;
    // Vence a los 50 ms con el arranque todavía en curso: responde a tiempo, sin esperar a que termine.
    const vencido = await Promise.race([
      prepararPdf(50).catch((e: unknown) => e),
      new Promise((r) => setTimeout(() => r('esperó el arranque'), 2_000)),
    ]);
    expect(vencido).toMatchObject({ codigo: 'pdf_no_disponible', tecnico: expect.stringContaining('50 ms') });
    // El siguiente documento comparte ese arranque: no se lanza otro Chromium y el que llega no se cierra.
    const imprimir = generarPdf(dir, 'cotizacion-7.pdf', '<html/>');
    terminarArranque();
    await imprimir;
    expect(lanzar).toHaveBeenCalledTimes(1);
    expect(navegador.cerrado).toBe(cerrados);
    expect(await readdir(join(dir, 'pdf'))).toContain('cotizacion-7.pdf');
  });

  it('generarPdf conserva la causa del fallo en el registro técnico, sin el registro de llamadas', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'neltume-pdf-'));
    dirs.push(dir);
    navegador.falla = 'page.pdf: Target page, context or browser has been closed\nCall log:\n  - Juan Pérez';
    await expect(generarPdf(dir, 'cotizacion-5.pdf', '<html/>')).rejects.toMatchObject({
      codigo: 'pdf_no_disponible',
      tecnico:
        'Falló la generación de cotizacion-5.pdf: page.pdf: Target page, context or browser has been closed',
    });
  });
});

describe('Notas de pedido emitidas por fábrica', () => {
  it('al generar las notas, la de Santiago se guarda a nombre de Neltume.co; el cliente y el pedido a Panguipulli siguen iguales', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'neltume-pdf-fabricas-'));
    dirs.push(dir);
    const almacen = new Almacen(dir);
    const pedido = { modelo: 'MOLCO', madera: 'PINO OREGON', ancho: 0.82, alto: 2, medida: null, cantidad: 2, tipoMedida: 'hoja' };
    const cliente = { ...clienteVacio(), nombre: 'Ana Soto', rut: '12.345.678-5', telefono: '+56 9 1234 5678' };
    const llm = {
      interpretar: vi.fn().mockResolvedValue({ name: 'actualizar_cotizacion', input: { items: [pedido, { ...pedido, cantidad: 3 }], cliente } }),
    };
    const catalogo = { fuente: 'test', sha256: 'test', fecha: '2026-01-01', productos: [puerta] };
    const servicio = new Servicio(catalogo, llm, almacen, { nombre: 'Paula', email: 'paula@neltume.cl' });
    let q = (await servicio.ejecutar({ tipo: 'chat', mensaje: 'cotiza MOLCO' })).cotizacion;
    const ir = async (accion: Record<string, unknown>) =>
      (q = (await servicio.ejecutar({ ...conReceptor(accion), id: q.id, actualizada: q.actualizada } as never)).cotizacion);
    await ir({ tipo: 'emitir' });
    await ir({ tipo: 'aprobar' });
    await ir({ tipo: 'pago', monto: anticipoMinimo(q.montos.total) });
    await ir({ tipo: 'generar_nota', asignaciones: [{ indice: 0, fabrica: 'panguipulli' }, { indice: 1, fabrica: 'santiago' }] });

    const html = (archivo: string) =>
      (almacen.baseDatos().prepare('SELECT html FROM documentos_snapshot WHERE archivo = ?').get(archivo) as { html: string }).html;
    const [notaPanguipulli, notaSantiago] = q.notas;
    const santiago = html(notaSantiago.pdf);
    const panguipulli = html(notaPanguipulli.pdf);
    expect(santiago).toContain('<h2>Neltume.co</h2>');
    expect(textoVisible(santiago)).not.toMatch(/Ana Soto|12\.345\.678-5|1234 5678/);
    expect(santiago).not.toContain('class="otras"');
    expect(panguipulli).toContain('<h2>Ana Soto</h2>');
    expect(panguipulli).toContain(`La otra va a Santiago, <b>N.º ${notaSantiago.numero}</b>, con 1 ítem.`);
    expect(html(q.pdf!)).toContain('<h2>Ana Soto</h2>');
    // La nota de Santiago sigue con sus líneas y precios de fábrica.
    expect(notaSantiago.montos.lineas.map((l) => [l.indice, l.cantidad, l.precioUnitario])).toEqual([[1, 3, 100_000]]);

    // El cliente guardado no cambia.
    expect(almacen.obtener(q.id)!.cliente).toMatchObject({ nombre: 'Ana Soto', rut: '12.345.678-5', telefono: '+56 9 1234 5678' });
    // Recuperar la nota de Santiago desde su snapshot da el mismo documento.
    await rm(join(dir, 'pdf', notaSantiago.pdf));
    await servicio.ejecutar({ tipo: 'regenerar_pdf', id: q.id, actualizada: q.actualizada, documento: 'nota', fabrica: 'santiago' } as never);
    expect(existsSync(join(dir, 'pdf', notaSantiago.pdf))).toBe(true);
    expect(html(notaSantiago.pdf)).toBe(santiago);

    // La integración con Panguipulli no cambia: su pedido sigue nombrando la nota de Santiago y su orden de trabajo,
    // el aviso de la otra nota.
    const { pedidoDeNota, prepararEnvio } = await import('../src/servidor/integracion-pedido');
    expect(pedidoDeNota(q, notaPanguipulli).relatedOrders).toEqual([
      { factoryCode: expect.any(String), orderNumber: String(notaSantiago.numero), itemCount: 1 },
    ]);
    const envio = await prepararEnvio(q, notaPanguipulli, { db: almacen.baseDatos() });
    expect(envio.htmlProduccion).toContain('<p class="otras">');
    // La orden de trabajo va con la obra y el despacho, sin los datos del cliente ni los nombres del personal: la
    // fábrica no guarda datos personales. La nota comercial a Panguipulli sí los lleva.
    expect(envio.htmlProduccion).toContain('class="partes una"');
    expect(textoVisible(envio.htmlProduccion)).not.toMatch(/Ana Soto|12\.345\.678-5|1234 5678|Paula|Aprobada por|Emitida por/);
  });
});

describe('PDF fuera del bloqueo del almacén', () => {
  async function preparar() {
    const dir = await mkdtemp(join(tmpdir(), 'neltume-pdf-bloqueo-'));
    dirs.push(dir);
    const almacen = new Almacen(dir);
    const pedido = {
      modelo: 'MOLCO',
      madera: 'PINO OREGON',
      ancho: 0.82,
      alto: 2,
      medida: null,
      cantidad: 2,
      tipoMedida: 'hoja',
    };
    const llm = {
      interpretar: vi.fn().mockResolvedValue({
        name: 'actualizar_cotizacion',
        input: { items: [pedido], cliente: { ...clienteVacio(), nombre: 'Ana Soto' } },
      }),
    };
    const catalogo = { fuente: 'test', sha256: 'test', fecha: '2026-01-01', productos: [puerta] };
    const servicio = new Servicio(catalogo, llm, almacen, { nombre: 'Paula', email: 'paula@neltume.cl' });
    let q = (await servicio.ejecutar({ tipo: 'chat', mensaje: 'cotiza MOLCO' })).cotizacion;
    const intentar = (accion: Record<string, unknown>) =>
      servicio.ejecutar({ ...conReceptor(accion), id: q.id, actualizada: q.actualizada } as never);
    const ir = async (accion: Record<string, unknown>) => (q = (await intentar(accion)).cotizacion);
    const bloqueado = () => existsSync(join(dir, '.estado.lock'));
    // La sonda detecta el bloqueo cuando está tomado.
    await almacen.transaccion(() => expect(bloqueado()).toBe(true));
    const regenerados = () => almacen.eventos(q.id).filter((e) => e.detalle === 'PDF regenerado').length;
    return { dir, almacen, intentar, ir, bloqueado, regenerados, actual: () => q };
  }

  it('emitir, generar la nota y regenerar un PDF abren Chromium con el almacén libre', async () => {
    const t = await preparar();
    const conBloqueo: boolean[] = [];
    navegador.alAbrir = async () => {
      conBloqueo.push(t.bloqueado());
    };
    await t.ir({ tipo: 'emitir' });
    await t.ir({ tipo: 'aprobar' });
    await t.ir({ tipo: 'pago', monto: anticipoMinimo(t.actual().montos.total) });
    await t.ir({ tipo: 'generar_nota', fabrica: 'panguipulli' });
    const archivo = join(t.dir, 'pdf', t.actual().pdf!);
    await rm(archivo);
    await expect(t.intentar({ tipo: 'regenerar_pdf', documento: 'cotizacion' })).resolves.toMatchObject({
      archivo: t.actual().pdf,
    });
    expect(existsSync(archivo)).toBe(true);
    expect(t.regenerados()).toBe(1);
    expect(conBloqueo.length).toBeGreaterThanOrEqual(5);
    expect(conBloqueo).not.toContain(true);
  });

  it('si la cotización cambia mientras se comprueba Chromium, emitir responde 409 sin gastar el número', async () => {
    const t = await preparar();
    const antes = t.almacen.correlativos();
    // Otra persona guarda mientras Chromium arranca: con el bloqueo tomado, esto quedaría esperando.
    navegador.alAbrir = async () => {
      navegador.alAbrir = null;
      await t.ir({ tipo: 'comentario', texto: 'Llamar el lunes' });
    };
    await expect(t.intentar({ tipo: 'emitir' })).rejects.toMatchObject({
      status: 409,
      codigo: 'version_obsoleta',
    });
    expect(t.almacen.correlativos()).toEqual(antes);
    await t.ir({ tipo: 'emitir' });
    expect(t.actual().numero).toBe(antes.siguienteCotizacion);
  });

  it('si la cotización cambia mientras se regenera, conserva el PDF recuperado y registra el evento', async () => {
    // Antes respondía 409 y borraba el PDF recién recuperado, aunque otra recuperación simultánea ya lo hubiera
    // entregado (esa encuentra el archivo y lo devuelve sin imprimir). Es el documento emitido, impreso desde su
    // snapshot: un comentario entretanto no lo invalida, así que queda y el evento se registra con la versión actual.
    const t = await preparar();
    await t.ir({ tipo: 'emitir' });
    const archivo = join(t.dir, 'pdf', t.actual().pdf!);
    await rm(archivo);
    navegador.alAbrir = async () => {
      navegador.alAbrir = null;
      await t.ir({ tipo: 'comentario', texto: 'Pidió otra copia' });
    };
    const r = await t.intentar({ tipo: 'regenerar_pdf', documento: 'cotizacion' });
    expect(r.archivo).toBe(t.actual().pdf);
    expect(r.cotizacion.actualizada).toBe(t.actual().actualizada);
    expect(existsSync(archivo)).toBe(true);
    expect(t.regenerados()).toBe(1);
    // Ya recuperado, se entrega sin volver a imprimirlo ni registrar otro evento.
    await t.ir({ tipo: 'regenerar_pdf', documento: 'cotizacion' });
    expect(existsSync(archivo)).toBe(true);
    expect(t.regenerados()).toBe(1);
  });

  it('si entretanto ese PDF dejó de ser el documento de la cotización, responde 409 sin borrarlo', async () => {
    const t = await preparar();
    await t.ir({ tipo: 'emitir' });
    const archivo = join(t.dir, 'pdf', t.actual().pdf!);
    await rm(archivo);
    navegador.alAbrir = async () => {
      navegador.alAbrir = null;
      await t.almacen.transaccion((u) => u.guardar({ ...u.obtener(t.actual().id)!, pdf: 'otro-documento.pdf' }));
    };
    await expect(t.intentar({ tipo: 'regenerar_pdf', documento: 'cotizacion' })).rejects.toMatchObject({
      status: 409,
      codigo: 'version_obsoleta',
    });
    expect(existsSync(archivo)).toBe(true);
    expect(t.regenerados()).toBe(0);
  });
});
