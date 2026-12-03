import { describe, expect, it } from 'vitest';
import type { Producto } from '../src/catalogo/tipos';
import { MARGENES_INICIALES, REGLAS } from '../src/negocio/precios';
import { consultarAjustesPorChat, type ConsultasChat } from '../src/servidor/consultas-chat';
import { configuracionNegocioPredeterminada } from '../src/servidor/configuracion-negocio';

const producto = (p: Partial<Producto> = {}): Producto => ({
  codigo: 'MOL-L-3-A',
  modelo: 'MOLCO',
  familia: 'PUERTA',
  tipo: null,
  madera: 'LENGA',
  medida: '0,80 A 0,85',
  anchoMin: 0.8,
  anchoMax: 0.85,
  largo: 2,
  precioNeto: 100_000,
  descripcion: 'MOLCO LENGA 0,80 A 0,85 MT X 2 MT',
  filaOrigen: 1,
  ...p,
});
const base = configuracionNegocioPredeterminada();
const consultas: ConsultasChat = {
  clientes: () => [],
  despachos: () => ({ filas: [], total: 0, pagina: 1, porPagina: 10, conteos: { produccion: 0, lista: 0, despachada: 0, completada: 0 } }),
  negocio: () => ({
    ...base,
    reglas: { ...REGLAS, margenes: { ...MARGENES_INICIALES }, descuentosPorCantidad: [{ desdePuertas: 10, porcentaje: 5 }] },
    empresa: { ...base.empresa, condicionesPago: '50 % al aprobar, 50 % contra entrega', plazoEntrega: '30 días hábiles' },
    transportistas: ['Starken', 'Retiro en fábrica'],
  }),
};
const consultar = (entrada: Parameters<typeof consultarAjustesPorChat>[2], productos: Producto[] = []) =>
  consultarAjustesPorChat(consultas, productos, entrada);

describe('consultar_ajustes en el chat general (solo lectura)', () => {
  it('ganancia de la categoría que nombra la persona, o todas', () => {
    expect(consultar({ tema: 'ganancias', categoria: 'puertas de lenga' })).toBe(
      'Ganancia por categoría:\n• Puertas sólidas Mara / Lenga: 55 %',
    );
    // «marcos finger» calza con las dos categorías finger.
    const finger = consultar({ tema: 'ganancias', categoria: 'marcos finger' });
    expect(finger).toContain('Marcos Pino Finger sin enchape: 100 %');
    expect(finger).toContain('Marcos Pino Finger enchapados: 75 %');
    expect(finger).not.toContain('Lenga');
    expect(consultar({ tema: 'ganancias' }).split('\n')).toHaveLength(12);
  });

  it('ganancia de un producto: su categoría y sus medidas con precio de venta fijo', () => {
    const productos = [producto(), producto({ codigo: 'MOL-L-4-A', medida: '0,90 A 0,95', anchoMin: 0.9, anchoMax: 0.95, precioVenta: 200_000 })];
    expect(consultar({ tema: 'ganancias', producto: { modelo: 'Molco', madera: 'lenga' } }, productos)).toBe(
      'MOLCO en LENGA es de la categoría Puertas sólidas Mara / Lenga: ganancia de 55 %.\n1 de sus 2 medidas tiene precio de venta fijo: 0,90 A 0,95 con 100 %.',
    );
    expect(consultar({ tema: 'ganancias', producto: { modelo: 'Pucón', madera: null } }, productos)).toContain('No encontré ese producto');
  });

  it('IVA, descuentos, vigencia, empresa y transportistas', () => {
    expect(consultar({ tema: 'iva' })).toBe('El IVA es 19 %.');
    expect(consultar({ tema: 'descuentos' })).toBe(
      'Descuento máximo por cotización: 50 %.\nDescuento por cantidad: desde 10 puertas, 5 %.',
    );
    expect(consultar({ tema: 'vigencia' })).toBe('Las cotizaciones vencen a los 10 días hábiles de emitidas.');
    expect(consultar({ tema: 'empresa' })).toContain('Plazo de entrega: 30 días hábiles');
    expect(consultar({ tema: 'transportistas' })).toBe('Transportistas: Starken, Retiro en fábrica.');
    expect(consultarAjustesPorChat({ ...consultas, negocio: undefined }, [], { tema: 'iva' })).toContain('Revísalos en Ajustes');
  });
});
